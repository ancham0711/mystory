import express, { Request, Response } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { PredictionServiceClient, helpers } from "@google-cloud/aiplatform";
import {
  DEFAULT_CHARACTER_LIST,
  DEFAULT_CHECKLIST,
  DEFAULT_SCRIPT,
  DEFAULT_VO,
} from "./server/defaults.js"; // note: .js extension for compiled ESM/CJS compliance

dotenv.config();

// Lazily initialize Gemini SDK client to prevent crash if key is missing on startup
let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined. Please add it in your Secrets / Env vars.");
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

async function streamOpenContent(fetchResponse: any, res: Response) {
  const body = fetchResponse.body;
  if (!body) return;

  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const processLine = (line: string) => {
    let trimmed = line.trim();
    if (!trimmed) return;
    
    // Remove "data:" prefix if present
    if (trimmed.startsWith("data:")) {
      trimmed = trimmed.slice(5).trim();
    }
    
    if (trimmed === "[DONE]") return;
    
    try {
      const parsed = JSON.parse(trimmed);
      let token = "";
      
      // Support OpenAI delta content
      if (parsed?.choices?.[0]?.delta?.content !== undefined) {
        token = parsed.choices[0].delta.content;
      } 
      // Support Anthropic delta text
      else if (parsed?.delta?.text !== undefined) {
        token = parsed.delta.text;
      }
      // Support standard choices text or message content or delta message content
      else if (parsed?.choices?.[0]?.text !== undefined) {
        token = parsed.choices[0].text;
      } else if (parsed?.choices?.[0]?.message?.content !== undefined) {
        token = parsed.choices[0].message.content;
      }
      // Support raw text field
      else if (parsed?.text !== undefined) {
        token = parsed.text;
      }
      
      if (token) {
        res.write(token);
      }
    } catch (e) {
      // If JSON.parse fails, maybe the line itself contains raw text or partial JSON
      // Let's see if we can find content via regex fallback on the raw line
      const contentMatch = trimmed.match(/"content"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (contentMatch && contentMatch[1]) {
        try {
          const unescaped = JSON.parse(`"${contentMatch[1]}"`);
          res.write(unescaped);
          return;
        } catch {}
      }
      const textMatch = trimmed.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (textMatch && textMatch[1]) {
        try {
          const unescaped = JSON.parse(`"${textMatch[1]}"`);
          res.write(unescaped);
          return;
        } catch {}
      }
    }
  };

  try {
    // Handle standard Async Iterator (most modern Node.js fetch engines)
    if (typeof body[Symbol.asyncIterator] === "function") {
      for await (const chunk of body) {
        const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
        buffer += text;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          processLine(line);
        }
      }
    } 
    // Fallback to Web Streams Reader
    else if (typeof body.getReader === "function") {
      const reader = body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          processLine(line);
        }
        if (done) break;
      }
    } 
    // Fallback to Node.js stream Events
    else if (typeof body.on === "function") {
      await new Promise<void>((resolve, reject) => {
        body.on("data", (chunk: any) => {
          const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
          buffer += text;
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            processLine(line);
          }
        });
        body.on("end", () => {
          resolve();
        });
        body.on("error", (err: any) => {
          reject(err);
        });
      });
    }
  } catch (streamErr) {
    console.error("Error reading stream body:", streamErr);
  }

  // Process leftover buffer
  if (buffer.trim()) {
    processLine(buffer);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Support large uploads (since scripts or VO files can be huge)
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // API Route - Get pre-populated/saved templates
  app.get("/api/project-defaults", (req: Request, res: Response) => {
    res.json({
      characterList: DEFAULT_CHARACTER_LIST,
      checklist: DEFAULT_CHECKLIST,
      originalScript: DEFAULT_SCRIPT,
      voiceOver: DEFAULT_VO,
    });
  });

  // API Route - Generate custom Hollywood image prompt via Gemini
  app.post("/api/generate-prompt", async (req: Request, res: Response) => {
    try {
      const {
        voBeat,
        previousVoBeat = "",
        nextVoBeat = "",
        characterList = "",
        checklist = "",
        originalScript = "",
        sequenceNumber = 1,
        globalStyle = "",
        revisionNotes = "",
        selectedLayout = "single",
        selectedCharacters = [],
        customApiKey = "",
        selectedModel = "gemini-3.5-flash",
        skipOriginalScript = false,
        optimizeCharList = false,
        mmoApiUrl = "",
      } = req.body;

      if (!voBeat) {
        res.status(400).json({ error: "Missing required voice over beat (voBeat)." });
        return;
      }

      const isOpenRouter = selectedModel.includes("/");
      const isMimo = selectedModel === "mimo-v2.5-pro";
      const isKimiMmo = selectedModel === "kimi-2.6-mmo";

      // Check for user-provided custom API key from request
      let client: GoogleGenAI | null = null;
      if (!isOpenRouter && !isMimo && !isKimiMmo) {
        if (customApiKey && typeof customApiKey === "string" && customApiKey.trim().length > 0) {
          client = new GoogleGenAI({
            apiKey: customApiKey.trim(),
            httpOptions: {
              headers: {
                "User-Agent": "aistudio-build",
              },
            },
          });
        } else {
          client = getGeminiClient();
        }
      }

      const systemInstruction = 
        `You are an elite Hollywood visual screenplay adapter and master AI image prompt engineer. ` +
        `Your task is to take a specific voice-over beat, analyze adjacent beats to ensure smooth visual continuity, ` +
        `reference the exact character descriptions & tags, check the screenplay guidelines, and craft a masterwork English prompt.`;

      // Structure explicit layout inputs
      let layoutGuide = "";
      if (selectedLayout === "horizontal") {
        layoutGuide = "BẮT BUỘC: Thiết kế prompt theo dạng hai đến ba khung hình ghép ngang (Horizontal Multi-panel layout, split-screen/diptych/triptych, side-by-side views). Set 'isMultiPanel': true và 'panelCount': 2.";
      } else if (selectedLayout === "vertical") {
        layoutGuide = "BẮT BUỘC: Thiết kế prompt theo dạng khung hình ghép dọc (Vertical Multi-panel layout, top-and-bottom views / stacked vertically). Set 'isMultiPanel': true và 'panelCount': 2.";
      } else {
        layoutGuide = "BẮT BUỘC: Sử dụng góc máy đơn chuẩn điện ảnh (Single screen cinematic shot). Set 'isMultiPanel': false và 'panelCount': 1.";
      }

      // Structure explicit character appearance constraints
      let charactersGuide = "";
      if (selectedCharacters && selectedCharacters.length > 0) {
        charactersGuide = `BẮT BUỘC có các nhân vật sau xuất hiện trong phân cảnh: ${selectedCharacters.join(", ")}. Các nhân vật khác không có trong danh sách lựa chọn trên thì KHÔNG được cho xuất hiện trong prompt này. Vui lòng loại bỏ mọi nhân vật khác.`;
      }

      // Optimize character list to save tokens
      let finalCharacterList = characterList;
      if (optimizeCharList && selectedCharacters && selectedCharacters.length > 0) {
        const lines = characterList.split("\n");
        const filteredLines = lines.filter((line: string) => {
          return selectedCharacters.some((charTag: string) => 
            line.toLowerCase().includes(charTag.toLowerCase())
          );
        });
        if (filteredLines.length > 0) {
          finalCharacterList = filteredLines.join("\n") + 
            "\n(Lưu ý: Đã tinh gọn danh sách nhân vật để tối ưu hóa chi phí token)";
        }
      }

      // Skip original script to save massive token budget
      const finalOriginalScript = skipOriginalScript 
        ? "(Lược bỏ: Đã tắt kịch bản gốc để tiết kiệm tối đa token và ngăn lỗi timeout 504)" 
        : originalScript;

      const promptToGemini = `
HÃY ĐÓNG VAI LÀ BIÊN KỊCH HOLLYWOOD VÀ CHUYÊN GIA PROMPT DÀNH CHO AI IMAGE GENERATOR (NHƯ MIDJOURNEY, STABLE DIFFUSION, IMAGEN).
Hãy tạo một prompt vẽ hình tiếng Anh xuất sắc, đạt tiêu chuẩn Hollywood Oscar dựa trên các thông số sau:

1. ĐOẠN VOICE OVER (VO) TRỌNG TÂM CẦN LÀM HÌNH (BEAT):
"${voBeat}"

${previousVoBeat ? `2. VO BEAT TRƯỚC ĐÓ (để đảm bảo tính liên tục - continuity):\n"${previousVoBeat}"` : ""}
${nextVoBeat ? `3. VO BEAT TIẾP THEO (để bổ trợ ngữ cảnh):\n"${nextVoBeat}"` : ""}

4. DANH SÁCH NHÂN VẬT & CHI TIẾT ĐỊNH DANH (Chỉ dùng các thẻ @Ten_Nhan_Vat này để đồng bộ):
${finalCharacterList}

5. CHECKLIST TIÊU CHUẨN AUDIT (Bắt buộc tuân thủ nghiêm ngặt):
${checklist}

6. KỊCH BẢN GỐC (Dùng để lấy thêm cốt truyện, chiều sâu cảm xúc):
${finalOriginalScript}

${globalStyle ? `7. PHONG CÁCH NGHỆ THUẬT RÕ RÀNG (ART STYLE / STYLE PROFILE):
BẮT BUỘC: Áp dụng phối hợp phong cách nghệ thuật dưới đây vào toàn bộ prompt hình ảnh:
"${globalStyle}"` : ""}

${revisionNotes ? `8. HƯỚNG DẪN ĐIỀU CHỈNH / Ý KIẾN SỬA ĐỔI TỪ SẢN XUẤT (REVISION NOTES):
BẮT BUỘC SỬA LẠI: Người dùng muốn chỉnh sửa lại prompt trước đó theo ý kiến sau. Hãy thích ứng và thay đổi thiết kế prompt theo đúng ý này:
"${revisionNotes}"` : ""}

---
YÊU CẦU PHÂN TÁCH BỐ CỰC & NHÂN VẬT (LAYOUT & CHARACTERS REQUIREMENT):
${layoutGuide}
${charactersGuide}

---
YÊU CẦU ĐẦU RA (OUTPUT CONSTRAINTS):
Bạn PHẢI trả về một đối tượng JSON có đúng cấu trúc sau và TUÂN THỦ đầy đủ các tiêu chuẩn từ Checklist:
{
  "sequenceNumber": ${sequenceNumber},
  "prompt": "...",  // Đoạn văn tiếng Anh hoàn chỉnh mô tả hình vẽ. Đọc kỹ các quy tắc viết prompt dưới đây.
  "isMultiPanel": ${selectedLayout !== "single"}, // Điền true nếu dùng bố cục đa khung hình (2-panel, 3-panel)
  "panelCount": ${selectedLayout === "single" ? 1 : 2}, // Số khung hình (1 hoặc 2)
  "continuityNotes": "...", // Giải thích cách bạn đã thiết kế để đảm bảo continuity từ beat trước hoặc chuẩn bị cho beat sau
  "auditReport": {
    "wordCount": 210, // Ước lượng số từ trong phần prompt này (phải tối thiểu 200 từ)
    "contextWordCount": 85, // Ước lượng số từ dùng để mô tả bối cảnh (phải tối thiểu 80 từ)
    "charactersUsed": ${JSON.stringify(selectedCharacters)}, // Danh sách mã nhân vật xuất hiện trong prompt
    "hasCostumeDescription": true, // Ghi true nếu đã có mô tả trang phục tối thiểu 20 từ đặt trong dấu ngoặc đơn () ngay sau từng tag nhân vật
    "hasHandStates": true, // Ghi true nếu mỗi nhân vật xuất hiện đều được mô tả rõ ràng trạng thái tay (ví dụ: tay cầm thiết bị, tay đặt lên bàn)
    "hasForbiddenPhrases": false // Ghi true nếu vô tình dính các cụm bị cấm như 'same as before', 'consistent with'. Phải là false!
  }
}

LƯU Ý QUAN TRỌNG KHI VIẾT PROMPT (BẮT BUỘC):
1. Đặt tên nhân vật dạng @Ten_Nhan_Vat kèm thông tin mô tả chi tiết trang phục trong dấu ngoặc đơn () tối thiểu 20 từ và trạng thái tay ở LÊN ĐẦU câu prompt (ngay sau số thứ tự ví dụ: "1. A detailed high-contrast cinematic scene featuring @Mason_Cole (@Mason_Cole is wearing a faded gray work shirt with the Vortex logo, dark grease-stained pants, black boots, holding a heavy metal wrench in his right hand)...") đúng theo quy tắc 5.4 và 3.4.1.
2. Tổng số từ của prompt bắt buộc phải lớn hơn hoặc bằng 200 từ. Hãy viết thật giàu chi tiếp điện ảnh (cinematic), góc camera (camera angles), ánh sáng (lighting elements), tường/sàn/vật liệu (ceiling, floors, reflections).
3. Đội ngũ sản xuất yêu cầu mô tả bối cảnh (environment context) chiếm tối thiểu 80 từ trong tổng số prompt.
4. Đồ vật quan trọng xuất hiện phải được tả đặc tả cơ học/vật lý rõ ràng trên 20 từ (ví dụ chiếc xe GT7 thon gọn, dải đèn led rực đỏ, lốp mòn sọc).
5. Không dùng các cụm từ tham chiếu mơ hồ hoặc lười biếng như "same as before", "consistent with previous", "this context remains". Phải mô tả lại bối cảnh một cách độc lập từ một góc máy sáng tạo mới (ví dụ thay vị trước đó là cận cảnh, giờ đây đổi sang góc máy rộng từ trên cao quay xuống)!
6. CONTINUITY LOGIC & CAMERA TRANSITIONS: Bản chất của logic liên kết này là sự chuyển tiếp mượt mà về bối cảnh và mạch truyện. Bạn bắt buộc phải phân tích kỹ lưỡng nội dung và bối cảnh hành động của phân đoạn trước (VO Beat trước đó), đoạn hiện tại và đoạn tiếp theo (VO Beat tiếp theo) để đảm bảo nội dung hình ảnh đúng mực, hợp lý và duy trì tiến trình không gian trung thực. Hãy chủ động ghi rõ các từ khóa chuyển động camera liên kết (ví dụ: pan, zoom, tilt, wide shot, close-up, transitions) để khớp trực quan với cốt truyện liền mạch.
7. Trả về JSON hợp lệ chuẩn, không thừa thãi ký tự nào ngoài cấu trúc JSON nêu trên.
8. Đảm bảo ngôn ngữ viết prompt vẽ hình là Tiếng Anh!
`;

      let responseText = "";

      if (isMimo) {
        const apiKey = "tp-cap7t1dl21hzdl3a28kmmacmptiemfczt5rm81ekd8xnku6k";
        const endpoint = "https://token-plan-cn.xiaomimimo.com/v1/chat/completions";

        const mimoResponse = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "mimo-v2.5-pro",
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: promptToGemini }
            ],
            response_format: { type: "json_object" },
            temperature: 0.7,
            stream: true,
          }),
          signal: AbortSignal.timeout(600000),
        });

        if (!mimoResponse.ok) {
          const errDetail = await mimoResponse.text();
          throw new Error(`XiaomiMiMo API error (Status ${mimoResponse.status}): ${errDetail}`);
        }

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });

        await streamOpenContent(mimoResponse, res);
      } else if (isKimiMmo) {
        const apiKey = (customApiKey && customApiKey.trim()) || process.env.KIMI_MMO_API_KEY;
        if (!apiKey) {
          res.status(400).json({ 
            error: "Thiếu NexusMMO API Key. Vui lòng dán/nhập khóa MMO API Key của bạn vào ô 'MMO Key' ở góc trên bên ý để tiếp tục." 
          });
          return;
        }

        // Custom MMO base endpoint or fallback
        const baseEndpoint = mmoApiUrl && mmoApiUrl.trim().length > 0
          ? mmoApiUrl.trim()
          : "https://www.nexusmmo.store/api4/v1";

        let endpoint = baseEndpoint;
        if (endpoint.endsWith("/")) {
          endpoint = endpoint.slice(0, -1);
        }
        if (!endpoint.endsWith("/chat/completions")) {
          endpoint = `${endpoint}/chat/completions`;
        }

        const mmoResponse = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey.trim()}`,
          },
          body: JSON.stringify({
            model: "kimi-k2.6",
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: promptToGemini }
            ],
            response_format: { type: "json_object" },
            temperature: 0.7,
            stream: true,
          }),
          signal: AbortSignal.timeout(600000),
        });

        if (!mmoResponse.ok) {
          let errDetail = await mmoResponse.text();
          errDetail = errDetail.trim();
          if (mmoResponse.status === 504 || errDetail.includes("FUNCTION_INVOCATION_TIMEOUT") || errDetail.includes("TIMEOUT")) {
            throw new Error(
              `Cổng API phụ của bên thứ ba (NexusMMO) bị quá tải hoặc phản hồi vượt quá giới hạn thời gian (504 Gateway Timeout / FUNCTION_INVOCATION_TIMEOUT).\n\n` +
              `💡 Lời khuyên khắc phục:\n` +
              `1. Vui lòng bật tùy chọn "Tắt gửi Kịch bản gốc" và "Lọc nhân vật" trong thanh cấu hình bên dưới của ứng dụng để giảm 90% dung lượng Context gửi đi.\n` +
              `2. Hãy thử nhấp nút Tạo lại (Generate) sau 10-15 giây để gửi lại yêu cầu với dung lượng nhỏ hơn.`
            );
          }
          throw new Error(`NexusMMO API error (Status ${mmoResponse.status}): ${errDetail}`);
        }

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });

        await streamOpenContent(mmoResponse, res);
      } else if (isOpenRouter) {
        const apiKey = (customApiKey && customApiKey.trim()) || process.env.OPENROUTER_API_KEY;
        if (!apiKey) {
          res.status(400).json({ 
            error: "Thiếu OpenRouter API Key. Mô hình OpenRouter yêu cầu khóa xác thực để hoạt động. Vui lòng dán khóa OpenRouter của bạn vào ô 'API Key' ở góc trên bên phải." 
          });
          return;
        }

        const orResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey.trim()}`,
            "HTTP-Referer": process.env.APP_URL || "https://ai.studio/build",
            "X-Title": "VisionScript VO Prompt Suite",
          },
          body: JSON.stringify({
            model: selectedModel,
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: promptToGemini }
            ],
            response_format: { type: "json_object" },
            temperature: 0.7,
            stream: true,
          }),
          signal: AbortSignal.timeout(600000),
        });

        if (!orResponse.ok) {
          const errDetail = await orResponse.text();
          throw new Error(`OpenRouter API error (Status ${orResponse.status}): ${errDetail}`);
        }

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });

        await streamOpenContent(orResponse, res);
      } else {
        if (!client) {
          throw new Error("Gemini client is not initialized.");
        }
        const responseStream = await client.models.generateContentStream({
          model: selectedModel,
          contents: promptToGemini,
          config: {
            systemInstruction: systemInstruction,
            responseMimeType: "application/json",
            temperature: 0.7,
          },
        });

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });

        for await (const chunk of responseStream) {
          const text = chunk.text;
          if (text) {
            res.write(text);
          }
        }
      }

      res.end();
    } catch (error: any) {
      console.error("Content Generation Error:", error);
      let errMsg = error.message || "An error occurred during image prompt generation.";
      if (error.name === "TimeoutError" || error.message?.includes("timeout") || error.message?.includes("Timeout")) {
        errMsg = "Quá thời gian chờ phản hồi từ nhà cung cấp mô hình AI (Phản hồi kéo dài hơn 10 phút). Lời khuyên: Vui lòng click bật tùy chọn 'Tắt gửi Kịch bản gốc' và 'Lọc nhân vật' dưới thanh cấu hình để giảm 90% dung lượng gửi đi giúp tăng tốc xử lý và tránh quá tải API.";
      }
      if (res.headersSent) {
        res.write(`\n\nERROR_STREAM_FAIL: ${errMsg}`);
        res.end();
      } else {
        res.status(500).json({
          error: errMsg,
          details: error.stack,
        });
      }
    }
  });

  // API Route - Call Prediction using Google Cloud AI Platform (@google-cloud/aiplatform)
  app.post("/api/vertex-predict", async (req: Request, res: Response) => {
    try {
      const {
        projectId = "",
        location = "us-central1",
        endpointId = "",
        inputText = "",
        serviceAccountKey = "",
        simulate = false
      } = req.body;

      if (simulate) {
        // Return a beautifully simulated prediction response to demonstrate how the parser handles it safely
        res.json({
          simulated: true,
          predictions: [
            {
              content: `Xin chào! Đây là dữ liệu phản hồi mô phỏng (simulation) từ tính năng kiểm thử kết nối Google Cloud Vertex AI (@google-cloud/aiplatform).

Mã nguồn Node.js / TypeScript được sử dụng trong hệ thống:
============================================================
import { PredictionServiceClient, helpers } from "@google-cloud/aiplatform";

const client = new PredictionServiceClient({
  apiEndpoint: "${location}-aiplatform.googleapis.com",
  credentials: ${serviceAccountKey ? "JSON.parse(credentialsData)" : "/* Tải tự động qua Google ADC (Application Default Credentials) */"}
});

const endpoint = "projects/${projectId || "MY-GCP-PROJECT"}/locations/${location}/endpoints/${endpointId || "MY-ENDPOINT-ID"}";
const instances = [helpers.toValue({ prompt: "${inputText.replace(/"/g, '\\"') || "Chào bạn!"}" })];

const [response] = await client.predict({ endpoint, instances });
console.log(response.predictions);
============================================================

Thư viện @google-cloud/aiplatform hiện đã được cài đặt và cấu hình thành công trên máy chủ! Bạn có thể khai báo một GCP Service Account hợp lệ để thực thi các yêu cầu dự báo thời gian thực khác.`,
            }
          ]
        });
        return;
      }

      if (!projectId || !endpointId) {
        res.status(400).json({ error: "Thiếu thông tin Project ID hoặc Endpoint ID để gọi tới GCP Vertex AI thực tế. Hãy chọn chế độ mô phỏng để chạy thử." });
        return;
      }

      const clientOptions: any = {
        apiEndpoint: `${location}-aiplatform.googleapis.com`,
      };

      if (serviceAccountKey && serviceAccountKey.trim()) {
        try {
          clientOptions.credentials = JSON.parse(serviceAccountKey);
        } catch (jsonErr) {
          res.status(400).json({ error: "Định dạng JSON của Service Account Private Key không hợp lệ." });
          return;
        }
      }

      const client = new PredictionServiceClient(clientOptions);
      const endpoint = `projects/${projectId}/locations/${location}/endpoints/${endpointId}`;
      
      const instances = [
        helpers.toValue({
          prompt: inputText || "Hãy giới thiệu ngắn gọn về Vertex AI."
        })
      ];

      const request = {
         endpoint,
         instances,
      };

      const [response] = await client.predict(request);
      res.json(response);

    } catch (error: any) {
      console.error("Vertex Prediction Error:", error);
      res.status(500).json({
        error: error.message || "Đã xảy ra lỗi trong quá trình xử lý gửi yêu cầu Vertex AI Prediction.",
        details: error.stack,
      });
    }
  });

  // Share system status & api status
  app.get("/api/health", (req: Request, res: Response) => {
    res.json({
      status: "ok",
      current_time: new Date().toISOString(),
      gemini_configured: !!process.env.GEMINI_API_KEY,
      openrouter_configured: !!process.env.OPENROUTER_API_KEY,
      mimo_configured: true,
    });
  });

  // Integrate Vite dev server middleware in non-production environments
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static frontend assets in production mode
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // PORT is 3000 as per development guidelines
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server successfully started at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start full-stack server application:", err);
});
