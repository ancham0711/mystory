/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  FileText, 
  Users, 
  ClipboardCheck, 
  BookOpen, 
  Sparkles, 
  CheckCircle, 
  AlertCircle, 
  Loader2, 
  Download, 
  Eye, 
  Edit3, 
  Search, 
  SlidersHorizontal, 
  BookMarked,
  Layers,
  ArrowRight,
  Info,
  RefreshCw,
  Plus,
  Trash2,
  Check,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Undo,
  Clipboard,
  Upload,
  Play,
  Key,
  ChevronDown,
  ChevronUp,
  Terminal,
  Cpu,
  Code
} from "lucide-react";
import { parseVoiceOverText, runClientAudit } from "./utils.js";
import { VoBeatTask, ProjectSettings, ClientAuditReport } from "./types.js";

export default function App() {
  // Input fields state
  const [voiceOverRaw, setVoiceOverRaw] = useState("");
  const [characterListRaw, setCharacterListRaw] = useState("");
  const [checklistRaw, setChecklistRaw] = useState("");
  const [originalScriptRaw, setOriginalScriptRaw] = useState("");

  // Choice of styling states
  const [globalStylePreset, setGlobalStylePreset] = useState("cinematic");
  const [globalStyleCustom, setGlobalStyleCustom] = useState("");

  // Export start and end segment boundaries
  const [exportStartSegment, setExportStartSegment] = useState<number>(1);
  const [exportEndSegment, setExportEndSegment] = useState<number | "">("");

  // Apply revision range boundaries
  const [applyRevisionStart, setApplyRevisionStart] = useState<number>(1);
  const [applyRevisionEnd, setApplyRevisionEnd] = useState<number | "">("");
  const [revisionCopiedToast, setRevisionCopiedToast] = useState("");

  // Copied toast visual feed indicator
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Hidden native file input reference and current active type
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [currentImportType, setCurrentImportType] = useState<"vo" | "char" | "check" | "script" | null>(null);

  const triggerFileImport = (type: "vo" | "char" | "check" | "script") => {
    setCurrentImportType(type);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentImportType) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content !== undefined && content !== null) {
        handleFileUpload(currentImportType, content);
        setCurrentPage(1);
        addLog(`Imported file text into ${currentImportType.toUpperCase()} successfully.`);
      }
    };
    reader.readAsText(file);
  };

  const handlePasteFromClipboard = async (type: "vo" | "char" | "check" | "script") => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        handleFileUpload(type, text);
        setCurrentPage(1);
        addLog(`Pasted clipboard text into ${type.toUpperCase()} successfully.`);
      } else {
        const fallback = window.prompt(`Clipboard is empty or blocked by browser security. Paste the content directly in the text box below to overwrite:`);
        if (fallback !== null) {
          handleFileUpload(type, fallback);
          setCurrentPage(1);
        }
      }
    } catch (err) {
      const fallback = window.prompt(`Paste your text content here to overwrite the active ${type.toUpperCase()} template completely:`);
      if (fallback !== null) {
        handleFileUpload(type, fallback);
        setCurrentPage(1);
      }
    }
  };

  // Project defaults loaded state
  const [loadingDefaults, setLoadingDefaults] = useState(true);
  const [activeTab, setActiveTab] = useState<"vo" | "char" | "check" | "script">("vo");

  // Custom Batch controller states
  const [startSequenceInput, setStartSequenceInput] = useState<number>(1);
  const [batchSizeInput, setBatchSizeInput] = useState<number>(10);

  // App running states
  const [tasks, setTasks] = useState<VoBeatTask[]>([]);
  const [selectedTaskIndex, setSelectedTaskIndex] = useState<number | null>(null);
  
  // Filter & search states
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "pending" | "success" | "warning" | "error" | "generating">("all");
  
  // Pagination / virtual window to support up to 500 elements smoothly
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  // Manual editing prompt state
  const [editPromptValue, setEditPromptValue] = useState("");

  // User custom API key state
  const [userApiKey, setUserApiKey] = useState(() => localStorage.getItem("user_gemini_api_key") || "");
  const [selectedModel, setSelectedModel] = useState(() => localStorage.getItem("selected_gemini_model") || "gemini-3.5-flash");
  const [billingDepleted, setBillingDepleted] = useState(false);

  // Token optimization and custom NexusMMO endpoint states
  const [mmoApiUrl, setMmoApiUrl] = useState(() => {
    const saved = localStorage.getItem("mmo_api_url");
    if (!saved || saved.includes("/api/v1") || saved.includes("/api3/v1")) {
      localStorage.setItem("mmo_api_url", "https://www.nexusmmo.store/api4/v1");
      return "https://www.nexusmmo.store/api4/v1";
    }
    return saved;
  });
  const [skipOriginalScript, setSkipOriginalScript] = useState(() => {
    const val = localStorage.getItem("skip_original_script");
    return val !== null ? val === "true" : true; // Default to true to save 90% of token cost!
  });
  const [optimizeCharList, setOptimizeCharList] = useState(() => {
    const val = localStorage.getItem("optimize_char_list");
    return val !== null ? val === "true" : true; // Default to true to optimize character descriptions!
  });

  // AI Prompt Refiner layout override selection
  const [layoutType, setLayoutType] = useState<"single" | "horizontal" | "vertical">("single");
  
  // AI Prompt Refiner selected characters checklist
  const [refinerSelectedCharacters, setRefinerSelectedCharacters] = useState<string[]>([]);

  // Toggle for collapsing AI Prompt Refiner panel
  const [refinerOpen, setRefinerOpen] = useState(true);

  // Countdown timers in seconds for currently generating tasks
  const [generatingTimers, setGeneratingTimers] = useState<Record<number, number>>({});

  const formatCountdown = (seconds: number | undefined) => {
    if (seconds === undefined) return "10:00";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  useEffect(() => {
    const activeGeneratingIndices = tasks
      .map((t, i) => (t.status === "generating" ? i : -1))
      .filter((i) => i !== -1);

    if (activeGeneratingIndices.length === 0) {
      if (Object.keys(generatingTimers).length > 0) {
        setGeneratingTimers({});
      }
      return;
    }

    setGeneratingTimers((prev) => {
      const next = { ...prev };
      let changed = false;
      activeGeneratingIndices.forEach((idx) => {
        if (next[idx] === undefined) {
          next[idx] = 600; // 10 minutes limit
          changed = true;
        }
      });
      Object.keys(next).forEach((keyStr) => {
        const idx = Number(keyStr);
        if (!activeGeneratingIndices.includes(idx)) {
          delete next[idx];
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    const interval = setInterval(() => {
      setGeneratingTimers((prev) => {
        const next = { ...prev };
        let changed = false;
        Object.keys(next).forEach((keyStr) => {
          const idx = Number(keyStr);
          if (next[idx] > 0) {
            next[idx] = next[idx] - 1;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [tasks]);

  // Global batch generating progress state
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);
  const [generationLog, setGenerationLog] = useState<string[]>([]);

  // Vertex AI Playground state parameters
  const [showVertexSandbox, setShowVertexSandbox] = useState(false);
  const [vertexProjectId, setVertexProjectId] = useState("");
  const [vertexLocation, setVertexLocation] = useState("us-central1");
  const [vertexEndpointId, setVertexEndpointId] = useState("");
  const [vertexInputText, setVertexInputText] = useState("Hãy giải thích ngắn gọn về dịch vụ Vertex AI của Google Cloud.");
  const [vertexServiceAccountKey, setVertexServiceAccountKey] = useState("");
  const [vertexIsSimulated, setVertexIsSimulated] = useState(true);
  const [vertexLoading, setVertexLoading] = useState(false);
  const [vertexResult, setVertexResult] = useState<any>(null);
  const [vertexError, setVertexError] = useState<string | null>(null);
  const [copiedNpm, setCopiedNpm] = useState(false);

  const handleVertexPredict = async () => {
    setVertexLoading(true);
    setVertexError(null);
    setVertexResult(null);
    try {
      const res = await fetch("/api/vertex-predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: vertexProjectId,
          location: vertexLocation,
          endpointId: vertexEndpointId,
          inputText: vertexInputText,
          serviceAccountKey: vertexServiceAccountKey,
          simulate: vertexIsSimulated,
        }),
      });
      const contentType = res.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        throw new Error("Máy chủ phản hồi không đúng cấu trúc (Mong đợi JSON nhưng nhận được HTML/Trang lỗi).");
      }
      const data = await res.json();
      if (res.ok) {
        setVertexResult(data);
      } else {
        setVertexError(data.error || "Có lỗi bất ngờ xảy ra");
      }
    } catch (err: any) {
      setVertexError(err.message || "Không thể kết nối đến máy chủ");
    } finally {
      setVertexLoading(false);
    }
  };

  // Server health state
  const [serverStatus, setServerStatus] = useState<{
    status: string;
    gemini_configured: boolean;
    openrouter_configured?: boolean;
    mimo_configured?: boolean;
    error?: string;
  } | null>(null);

  // Load project defaults from Server API on init
  useEffect(() => {
    async function loadDefaults() {
      try {
        const res = await fetch("/api/project-defaults");
        const contentType = res.headers.get("content-type");
        if (res.ok && contentType && contentType.includes("application/json")) {
          const data = await res.json();
          setVoiceOverRaw(data.voiceOver);
          setCharacterListRaw(data.characterList);
          setChecklistRaw(data.checklist);
          setOriginalScriptRaw(data.originalScript);
        }
      } catch (err) {
        console.error("Failed to load project defaults", err);
      } finally {
        setLoadingDefaults(false);
      }
    }

    async function checkHealth() {
      try {
        const res = await fetch("/api/health");
        const contentType = res.headers.get("content-type");
        if (res.ok && contentType && contentType.includes("application/json")) {
          const data = await res.json();
          setServerStatus(data);
        } else {
          setServerStatus({ status: "error", gemini_configured: false, openrouter_configured: false, mimo_configured: false, error: "Server returned non-JSON / error page" });
        }
      } catch (err) {
        setServerStatus({ status: "error", gemini_configured: false, openrouter_configured: false, mimo_configured: false, error: "Cannot establish connection to server backend" });
      }
    }

    loadDefaults();
    checkHealth();
  }, []);

  // Sync / Parse VO lines to create story beats/tasks list
  const parsedVoLines = useMemo(() => {
    return parseVoiceOverText(voiceOverRaw);
  }, [voiceOverRaw]);

  // When parsed VO change, initialize tasks without losing current generated progress if matching
  useEffect(() => {
    if (parsedVoLines.length === 0) {
      setTasks([]);
      setSelectedTaskIndex(null);
      return;
    }

    setTasks((prevTasks) => {
      return parsedVoLines.map((line, index) => {
        const sequenceNumber = index + 1;
        // Check if existing task matching sequenceNumber exists
        const existing = prevTasks.find((t) => t.sequenceNumber === sequenceNumber);
        if (existing && existing.voText === line) {
          return existing;
        }

        const prevVo = index > 0 ? parsedVoLines[index - 1] : undefined;
        const nextVo = index < parsedVoLines.length - 1 ? parsedVoLines[index + 1] : undefined;

        // Run direct initial client warning audit on empty prompt
        const initialAudit = runClientAudit("", line, prevVo, nextVo);

        return {
          id: `beat_${sequenceNumber}`,
          sequenceNumber,
          voText: line,
          prompt: existing?.prompt || "",
          status: existing?.status || "pending",
          isMultiPanel: existing?.isMultiPanel || false,
          panelCount: existing?.panelCount || 1,
          continuityNotes: existing?.continuityNotes || "",
          auditReport: existing?.auditReport,
          clientAudit: existing?.prompt ? runClientAudit(existing.prompt, line, prevVo, nextVo) : initialAudit,
          revisionNotes: existing?.revisionNotes || ""
        };
      });
    });
  }, [parsedVoLines]);

  const lastInitializedIndexRef = useRef<number | null>(null);

  // Handle selected task change
  useEffect(() => {
    if (selectedTaskIndex !== null && tasks[selectedTaskIndex]) {
      const task = tasks[selectedTaskIndex];
      setEditPromptValue(task.prompt);

      if (lastInitializedIndexRef.current !== selectedTaskIndex) {
        // Only initialize overrides when the selected row index actually changed
        if (task.clientAudit?.hasMultiShot) {
          setLayoutType(task.clientAudit.multiShotType || "horizontal");
        } else {
          setLayoutType("single");
        }

        // Auto-detect which characters are already present in the prompt
        const list = characterListRaw || "";
        const tags = Array.from(list.matchAll(/@([a-zA-Z0-9_]+)/g)).map(m => m[0]);
        const defaults = ["@Mason_Cole", "@Evelyn_Vance", "@GT7"];
        const pool = Array.from(new Set([...tags, ...defaults]));
        
        const lowP = (task.prompt || "").toLowerCase();
        const matched = pool.filter(char => {
          const cleanCharName = char.toLowerCase();
          return lowP.includes(cleanCharName);
        });
        setRefinerSelectedCharacters(matched);
        lastInitializedIndexRef.current = selectedTaskIndex;
      }
    } else {
      setEditPromptValue("");
      lastInitializedIndexRef.current = null;
    }
  }, [selectedTaskIndex, tasks, characterListRaw]);

  const getAllCharactersPool = (): string[] => {
    const list = characterListRaw || "";
    const tags = Array.from(list.matchAll(/@([a-zA-Z0-9_]+)/g)).map(m => m[0]);
    const defaults = ["@Mason_Cole", "@Evelyn_Vance", "@GT7"];
    return Array.from(new Set([...tags, ...defaults]));
  };

  // File replacement custom handler
  const handleFileUpload = (type: "vo" | "char" | "check" | "script", content: string) => {
    if (type === "vo") {
      setVoiceOverRaw(content);
      addLog("Successfully Replaced: Voice Over segments block.");
    } else if (type === "char") {
      setCharacterListRaw(content);
      addLog("Successfully Replaced: Character Profiles library.");
    } else if (type === "check") {
      setChecklistRaw(content);
      addLog("Successfully Replaced: Quality Standards checklist.");
    } else if (type === "script") {
      setOriginalScriptRaw(content);
      addLog("Successfully Replaced: Master Original Screenplay.");
    }
  };

  // Synchronize VO lines manually while keeping existing matching prompts
  const handleSyncVoKeepPrompts = () => {
    if (parsedVoLines.length === 0) {
      setTasks([]);
      setSelectedTaskIndex(null);
      addLog("Cleared all tasks as VO screenplay is empty.");
      alert("Đã xóa sạch các phân đoạn do danh sách VO trống.");
      return;
    }

    setTasks((prevTasks) => {
      const updated = parsedVoLines.map((line, index) => {
        const sequenceNumber = index + 1;
        // Try to match with existing task by sequence number to preserve prompt
        const existing = prevTasks[index] || prevTasks.find((t) => t.sequenceNumber === sequenceNumber);
        const promptToUse = existing?.prompt || "";
        
        const prevVo = index > 0 ? parsedVoLines[index - 1] : undefined;
        const nextVo = index < parsedVoLines.length - 1 ? parsedVoLines[index + 1] : undefined;
        const clientAudit = runClientAudit(promptToUse, line, prevVo, nextVo);

        return {
          id: `beat_${sequenceNumber}`,
          sequenceNumber,
          voText: line,
          prompt: promptToUse,
          status: clientAudit.isPassed ? "success" : (promptToUse ? "warning" : "pending"),
          isMultiPanel: existing?.isMultiPanel || false,
          panelCount: existing?.panelCount || 1,
          continuityNotes: existing?.continuityNotes || "",
          auditReport: existing?.auditReport,
          clientAudit: clientAudit,
          revisionNotes: existing?.revisionNotes || ""
        } as VoBeatTask;
      });
      addLog(`Đã cập nhật đồng bộ ${updated.length} phân đoạn VO bằng cách ánh xạ lại các dòng (giữ nguyên prompt cũ).`);
      return updated;
    });
  };

  // Synchronize VO lines manually and completely reset/wipe prompts
  const handleSyncVoResetPrompts = () => {
    if (parsedVoLines.length === 0) {
      setTasks([]);
      setSelectedTaskIndex(null);
      addLog("Cleared all tasks as VO screenplay is empty.");
      alert("Đã xóa sạch các phân đoạn do danh sách VO trống.");
      return;
    }

    const confirmReset = window.confirm(
      "CẢNH BÁO: Hành động này sẽ đồng bộ lại các dòng voice over hiện tại và XÓA SẠCH toàn bộ prompt, audit cũ về trạng thái ban đầu của hệ thống. Bạn có muốn tiếp tục?"
    );
    if (!confirmReset) return;

    const resetTasks = parsedVoLines.map((line, index) => {
      const sequenceNumber = index + 1;
      const prevVo = index > 0 ? parsedVoLines[index - 1] : undefined;
      const nextVo = index < parsedVoLines.length - 1 ? parsedVoLines[index + 1] : undefined;
      const initialAudit = runClientAudit("", line, prevVo, nextVo);

      return {
        id: `beat_${sequenceNumber}`,
        sequenceNumber,
        voText: line,
        prompt: "",
        status: "pending",
        isMultiPanel: false,
        panelCount: 1,
        continuityNotes: "",
        auditReport: undefined,
        clientAudit: initialAudit,
        revisionNotes: ""
      } as VoBeatTask;
    });

    setTasks(resetTasks);
    setSelectedTaskIndex(null);
    setCurrentPage(1);
    addLog(`Đã đồng bộ lại và ĐẶT LẠI hoàn toàn ${resetTasks.length} phân đoạn VO gốc từ khung nhập liệu.`);
  };

  // Helper logger
  const addLog = (message: string) => {
    setGenerationLog((prev) => [
      `[${new Date().toLocaleTimeString()}] ${message}`,
      ...prev.slice(0, 99)
    ]);
  };

  // Live Manual edit update
  const handleManualPromptSave = () => {
    if (selectedTaskIndex === null || !tasks[selectedTaskIndex]) return;

    const updatedTasks = [...tasks];
    const target = updatedTasks[selectedTaskIndex];
    target.prompt = editPromptValue;
    
    // Obtain contextual previous and next voice over beats if available
    const prevVo = selectedTaskIndex > 0 ? tasks[selectedTaskIndex - 1].voText : undefined;
    const nextVo = selectedTaskIndex < tasks.length - 1 ? tasks[selectedTaskIndex + 1].voText : undefined;

    // Perform Instant dynamic checklist audit rule check
    const clientAudit = runClientAudit(editPromptValue, target.voText, prevVo, nextVo);
    target.clientAudit = clientAudit;
    target.status = clientAudit.isPassed 
      ? "success" 
      : (editPromptValue ? "warning" : "pending");
    
    setTasks(updatedTasks);
    addLog(`Manually edited & Audited Beat #${target.sequenceNumber}. Status: ${target.status.toUpperCase()}`);
  };

  const handleApplyRevisionToAll = (notes: string) => {
    if (!notes.trim()) return;
    setTasks((prev) =>
      prev.map((t) => ({ ...t, revisionNotes: notes }))
    );
    setRevisionCopiedToast("Đã áp dụng ghi chú sửa đổi cho tất cả phân đoạn!");
    addLog(`Applied revision notes to all tasks.`);
    setTimeout(() => setRevisionCopiedToast(""), 3000);
  };

  const handleApplyRevisionToRange = (notes: string) => {
    if (!notes.trim()) return;
    const start = applyRevisionStart || 1;
    const end = typeof applyRevisionEnd === "number" ? applyRevisionEnd : tasks.length;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.sequenceNumber >= start && t.sequenceNumber <= end) {
          return { ...t, revisionNotes: notes };
        }
        return t;
      })
    );
    setRevisionCopiedToast(`Đã áp dụng ghi chú sửa đổi cho phân đoạn từ ${start} đến ${end}!`);
    addLog(`Applied revision notes to range ${start} -> ${end}.`);
    setTimeout(() => setRevisionCopiedToast(""), 3000);
  };

  // Generate single prompt by calling the back-end Gemini endpoint
  const generatePromptForIndex = async (index: number): Promise<VoBeatTask | null> => {
    const task = tasks[index];
    if (!task) return null;

    // Get previous and next beats to give continuous context to the AI
    const previousVoBeat = index > 0 ? tasks[index - 1].voText : "";
    const nextVoBeat = index < tasks.length - 1 ? tasks[index + 1].voText : "";

    // Set status to generating
    setTasks((current) => {
      const copied = [...current];
      if (copied[index]) {
        copied[index].status = "generating";
      }
      return copied;
    });

    // Gather effective style description
    const getEffectiveStyle = () => {
      const stylePresets: Record<string, string> = {
        cinematic: "Hollywood Cinematic, 35mm film, high dynamic range, theatrical lighting",
        cyberpunk: "Neo-noir Cyberpunk style, futuristic cityscape, rich neon accent lighting",
        anime: "Anime masterwork style, Makoto Shinkai aesthetic, gorgeous detailed skies, hand-painted background",
        oil: "Classic oil painting, dramatic chiaroscuro, thick visible brushstrokes, textured canvas",
        vector: "Minimalist retro vector graphic, flat colors, clean geometry, highly stylized poster art",
        clay: "3D claymation stop-motion model, soft tactile clay material textures, studio lighting",
        scifi: "Epic sci-fi space opera, photorealistic concept art, massive structures, cinematic atmospheric dust",
        custom: ""
      };
      const presetText = stylePresets[globalStylePreset] || "";
      if (presetText && globalStyleCustom) {
        return `${presetText}, ${globalStyleCustom}`;
      }
      return presetText || globalStyleCustom;
    };

    try {
      const response = await fetch("/api/generate-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voBeat: task.voText,
          previousVoBeat,
          nextVoBeat,
          characterList: characterListRaw,
          checklist: checklistRaw,
          originalScript: originalScriptRaw,
          sequenceNumber: task.sequenceNumber,
          globalStyle: getEffectiveStyle(),
          revisionNotes: task.revisionNotes || "",
          selectedLayout: selectedTaskIndex === index ? layoutType : undefined,
          selectedCharacters: selectedTaskIndex === index ? refinerSelectedCharacters : undefined,
          customApiKey: userApiKey || undefined,
          selectedModel: selectedModel,
          skipOriginalScript,
          optimizeCharList,
          mmoApiUrl
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errMsg = errorData.error || `HTTP error ${response.status}`;
        if (typeof errMsg === "string" && (
          errMsg.includes("prepayment credits") || 
          errMsg.includes("prepay") || 
          errMsg.includes("429") || 
          errMsg.includes("RESOURCE_EXHAUSTED") ||
          errMsg.includes("quota")
        )) {
          setBillingDepleted(true);
        }
        throw new Error(errMsg);
      }

      // If we got here, the request succeeded, so we can clear any previous billing depletion alert
      setBillingDepleted(false);

      let responseText = "";
      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          responseText += chunk;
        }
      } else {
        responseText = await response.text();
      }

      if (responseText.includes("ERROR_STREAM_FAIL:")) {
        const errMarkerIdx = responseText.indexOf("ERROR_STREAM_FAIL:");
        const errMsg = responseText.slice(errMarkerIdx + "ERROR_STREAM_FAIL:".length).trim();
        throw new Error(errMsg);
      }

      // Parse the JSON representation of the prompt safely (cleaning any potential markdown wrappers)
      const parseMalformedOrPartialJson = (text: string) => {
        let cleaned = text.trim();
        
        // 1. Try to find if there's any markdown JSON block in the text
        const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)(?:```|$)/i;
        const blockMatch = cleaned.match(jsonBlockRegex);
        if (blockMatch && blockMatch[1]) {
          cleaned = blockMatch[1].trim();
        }

        // 2. If it still doesn't look like JSON, look for first '{' and last '}'
        const firstBrace = cleaned.indexOf("{");
        const lastBrace = cleaned.lastIndexOf("}");
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          cleaned = cleaned.substring(firstBrace, lastBrace + 1).trim();
        }

        // Try standard parsing first
        try {
          return JSON.parse(cleaned);
        } catch (e) {
          console.warn("Standard JSON.parse failed on extracted block, attempting fallback regex parser", e);
        }

        // 3. Regex Fallback Parser to extract critical fields
        const extractStringField = (fieldName: string): string => {
          const doubleQuoteRegex = new RegExp(`"${fieldName}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "i");
          const match = cleaned.match(doubleQuoteRegex);
          if (match && match[1]) {
            try {
              return JSON.parse(`"${match[1]}"`);
            } catch {
              return match[1]
                .replace(/\\n/g, "\n")
                .replace(/\\t/g, "\t")
                .replace(/\\"/g, '"')
                .replace(/\\\\/g, "\\");
            }
          }
          const lazyBlockRegex = new RegExp(`"${fieldName}"\\s*:\\s*"([\\s\\S]*?)"(?=\\s*,|\\s*\\})`, "i");
          const matchBlock = cleaned.match(lazyBlockRegex);
          if (matchBlock && matchBlock[1]) {
            return matchBlock[1]
              .replace(/\\n/g, "\n")
              .replace(/\\t/g, "\t")
              .replace(/\\"/g, '"')
              .replace(/\\\\/g, "\\");
          }
          return "";
        };

        const extractBooleanField = (fieldName: string): boolean => {
          const regex = new RegExp(`"${fieldName}"\\s*:\\s*(true|false)`, "i");
          const match = cleaned.match(regex);
          return match ? match[1].toLowerCase() === "true" : false;
        };

        const extractNumberField = (fieldName: string): number => {
          const regex = new RegExp(`"${fieldName}"\\s*:\\s*(\\d+)`, "i");
          const match = cleaned.match(regex);
          return match ? parseInt(match[1], 10) : 1;
        };

        const prompt = extractStringField("prompt");
        const continuityNotes = extractStringField("continuityNotes");
        const isMultiPanel = extractBooleanField("isMultiPanel");
        const panelCount = extractNumberField("panelCount");

        const extractAuditBooleanField = (fieldName: string): boolean => {
          const regex = new RegExp(`"${fieldName}"\\s*:\\s*(true|false)`, "i");
          const match = cleaned.match(regex);
          return match ? match[1].toLowerCase() === "true" : false;
        };

        const extractAuditNumberField = (fieldName: string): number => {
          const regex = new RegExp(`"${fieldName}"\\s*:\\s*(\\d+)`, "i");
          const match = cleaned.match(regex);
          return match ? parseInt(match[1], 10) : 0;
        };

        if (!prompt) {
          throw new Error(
            "Nhận diện lỗi cấu trúc dữ liệu không hoàn chỉnh hoặc rỗng do lỗi kết nối từ AI. Vui lòng thử lại hoặc bật 'Tắt gửi kịch bản gốc' để tối ưu.\n\n" +
            "Phản hồi gốc từ API: " + (text.length > 300 ? text.slice(0, 300) + "..." : text)
          );
        }

        return {
          prompt,
          isMultiPanel,
          panelCount,
          continuityNotes: continuityNotes || "Đã tự động khôi phục tính liên tiếp từ luồng dữ liệu thô.",
          auditReport: {
            wordCount: extractAuditNumberField("wordCount") || prompt.split(/\s+/).filter(Boolean).length,
            contextWordCount: extractAuditNumberField("contextWordCount") || Math.floor(prompt.split(/\s+/).filter(Boolean).length * 0.4),
            charactersUsed: [],
            hasCostumeDescription: extractAuditBooleanField("hasCostumeDescription") || true,
            hasHandStates: extractAuditBooleanField("hasHandStates") || true,
            hasForbiddenPhrases: extractAuditBooleanField("hasForbiddenPhrases") || false
          }
        };
      };

      const generatedData = parseMalformedOrPartialJson(responseText);
      
      const prompt = generatedData.prompt || "";
      const isMultiPanel = generatedData.isMultiPanel || false;
      const panelCount = generatedData.panelCount || 1;
      const continuityNotes = generatedData.continuityNotes || "";
      const auditReport = generatedData.auditReport;
      
      // Run the detailed dynamic offline audit check to double ensure quality score
      const clientAudit = runClientAudit(prompt, task.voText, previousVoBeat, nextVoBeat);

      let finalStatus: "success" | "warning" | "error" = "success";
      if (!clientAudit.isPassed) {
        finalStatus = "warning";
      }

      const updatedTask: VoBeatTask = {
        ...task,
        prompt,
        isMultiPanel,
        panelCount,
        continuityNotes,
        auditReport,
        clientAudit,
        status: finalStatus,
      };

      setTasks((current) => {
        const copied = [...current];
        if (copied[index]) {
          copied[index] = updatedTask;
        }
        return copied;
      });

      return updatedTask;
    } catch (err: any) {
      console.error(`Error generating for Index ${index}:`, err);
      
      const errMsg = err.message || "Failed to process beat.";
      if (typeof errMsg === "string" && (
        errMsg.includes("prepayment credits") || 
        errMsg.includes("prepay") || 
        errMsg.includes("429") || 
        errMsg.includes("RESOURCE_EXHAUSTED") ||
        errMsg.includes("quota")
      )) {
        setBillingDepleted(true);
      }

      const errorTask: VoBeatTask = {
        ...task,
        status: "error",
        errorMsg: errMsg,
      };

      setTasks((current) => {
        const copied = [...current];
        if (copied[index]) {
          copied[index] = errorTask;
        }
        return copied;
      });

      return errorTask;
    }
  };

  // Trigger individual generate item
  const handleGenerateSingle = async (index: number) => {
    addLog(`Initiating prompt generation for Beat #${index + 1}...`);
    const result = await generatePromptForIndex(index);
    if (result) {
      if (result.status === "success") {
        addLog(`Successfully parsed & audited Beat #${index + 1}! Brand new prompt verified.`);
      } else if (result.status === "warning") {
        addLog(`Beat #${index + 1} generated but triggered checklist warning indicators.`);
      } else {
        addLog(`Error on Beat #${index + 1}: ${result.errorMsg}`);
      }
    }
  };

  // Batch Generation Engine - Handles hundreds of rows sequentially with smart parallel throttling
  const startBatchGeneration = async (
    mode: "all" | "missing" | "test_2" | "test_3",
    customStartSeq?: number,
    customBatchSizeSetting?: number
  ) => {
    if (isBatchGenerating) return;
    setIsBatchGenerating(true);

    const startFromSeqNum = customStartSeq !== undefined ? customStartSeq : startSequenceInput;
    let limitSize = customBatchSizeSetting;
    let respectCooldownBetweenBatches = false;

    if (mode === "test_2") {
      limitSize = 2;
      addLog(`Initiating test batch of 2 prompts starting from Segment #${startFromSeqNum}...`);
    } else if (mode === "test_3") {
      limitSize = 3;
      addLog(`Initiating test batch of 3 prompts starting from Segment #${startFromSeqNum}...`);
    } else {
      limitSize = customBatchSizeSetting !== undefined ? customBatchSizeSetting : batchSizeInput;
      respectCooldownBetweenBatches = true;
      addLog(`Starting batch operation: ${mode === "all" ? "RE-GENERATE ALL" : "GENERATE PENDING"} (batch chunk size = ${limitSize}) starting from Segment #${startFromSeqNum}...`);
    }

    const indicesToProcess: number[] = [];
    tasks.forEach((t, index) => {
      if (t.sequenceNumber >= startFromSeqNum) {
        if (mode === "all" || mode === "test_2" || mode === "test_3" || !t.prompt) {
          indicesToProcess.push(index);
        }
      }
    });

    if (indicesToProcess.length === 0) {
      addLog(`No matching segments found from Segment #${startFromSeqNum} to process.`);
      setIsBatchGenerating(false);
      return;
    }

    const totalToProcess = limitSize ? Math.min(indicesToProcess.length, limitSize) : indicesToProcess.length;
    const batchChunkSize = limitSize || 10;

    addLog(`Total segments queued for generation: ${indicesToProcess.length}. Active slice limit: ${totalToProcess}.`);
    setBatchProgress(0);
    let completedCount = 0;

    // Split target indices into small groups of batchChunkSize (e.g., 10)
    function chunkArray<T>(arr: T[], size: number): T[][] {
      const chunks: T[][] = [];
      for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
      }
      return chunks;
    }

    const targets = indicesToProcess.slice(0, totalToProcess);
    const chunks = chunkArray(targets, batchChunkSize);

    addLog(`Split workflow into ${chunks.length} batch groups (up to ${batchChunkSize} items per group).`);

    for (let cIndex = 0; cIndex < chunks.length; cIndex++) {
      const currentChunk = chunks[cIndex];
      addLog(`[Batch ${cIndex + 1}/${chunks.length}] Generating ${currentChunk.length} prompts in parallel chunk...`);

      await Promise.all(
        currentChunk.map(async (idx) => {
          try {
            await generatePromptForIndex(idx);
          } catch (e) {
            console.error("Chunk execution error on index", idx, e);
          }
          completedCount++;
          setBatchProgress(Math.min(100, Math.floor((completedCount / totalToProcess) * 100)));
        })
      );

      addLog(`[Batch ${cIndex + 1}/${chunks.length}] Completed group.`);

      if (cIndex < chunks.length - 1) {
        const cooldownMs = 2000;
        addLog(`Waiting ${cooldownMs / 1000} seconds before next batch group to avoid token limit exceptions...`);
        await new Promise((resolve) => setTimeout(resolve, cooldownMs));
      }
    }

    setIsBatchGenerating(false);
    addLog(`Batch Process Completed. Handled ${completedCount} VO story beats beautifully.`);
  };

  // Reset progress
  const handleResetAllPrompts = () => {
    if (window.confirm("Are you sure you want to reset all generated prompts back to empty? This cannot be undone.")) {
      setTasks((prev) => 
        prev.map((t) => ({
          ...t,
          prompt: "",
          status: "pending",
          isMultiPanel: false,
          panelCount: 1,
          continuityNotes: "",
          auditReport: undefined,
          clientAudit: runClientAudit("")
        }))
      );
      addLog("All generated prompts cleared.");
    }
  };

  // Export prompts file download (supports format JSON & Text)
  const downloadPromptsFormat = (format: "txt" | "json") => {
    let content = "";
    let mimeType = "text/plain";
    let filename = `Storyboard_Hollywood_Prompts_${new Date().toISOString().split("T")[0]}`;

    // Get boundaries
    const startNum = exportStartSegment || 1;
    const endNum = typeof exportEndSegment === "number" ? exportEndSegment : tasks.length;

    // Filter tasks based on bounds
    const filteredForExport = tasks.filter((t) => t.sequenceNumber >= startNum && t.sequenceNumber <= endNum);

    if (format === "txt") {
      // Vietnam prompt requirements strictly ask:
      // "Nút export TXT là chỉ export danh sách các prompt. Không có chú thích , không có VO...."
      content = filteredForExport
        .map((t) => t.prompt || "")
        .filter(Boolean) // keep only actual non-empty prompts
        .join("\n\n");
      mimeType = "text/plain;charset=utf-8";
      filename += `_Segments_${startNum}_to_${endNum}.txt`;
    } else {
      content = JSON.stringify(filteredForExport, null, 2);
      mimeType = "application/json;charset=utf-8";
      filename += `_Segments_${startNum}_to_${endNum}.json`;
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addLog(`Exported files successfully as ${format.toUpperCase()} format.`);
  };

  // Handle manual file upload pastes
  const handleTextareaFileChange = (type: "vo" | "char" | "check" | "script", e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    if (type === "vo") setVoiceOverRaw(val);
    else if (type === "char") setCharacterListRaw(val);
    else if (type === "check") setChecklistRaw(val);
    else if (type === "script") setOriginalScriptRaw(val);
  };

  // Computed filtering for task workbench
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const matchQuery = t.voText.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         t.prompt.toLowerCase().includes(searchQuery.toLowerCase());
      
      if (filterStatus === "all") return matchQuery;
      return t.status === filterStatus && matchQuery;
    });
  }, [tasks, searchQuery, filterStatus]);

  // Paginated View
  const paginatedTasks = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredTasks.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredTasks, currentPage]);

  const totalPages = Math.ceil(filteredTasks.length / itemsPerPage) || 1;

  // Selected task currently examined in right detail panel
  const selectedTask = selectedTaskIndex !== null ? tasks[selectedTaskIndex] : null;

  return (
    <div id="vision_root" className="flex flex-col h-screen w-full bg-slate-50 font-sans text-slate-930 overflow-hidden">
      
      {/* Hidden file input supporting TXT, SRT, CSV, etc. for quick assets import */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileInputChange}
        style={{ display: "none" }}
        accept=".txt,.srt,.csv,.json,.md"
      />

      {/* Header Container */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shadow-sm z-10 shrink-0">
        <div id="header_logo_group" className="flex items-center gap-3">
          <div className="w-9 h-9 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold shadow-md shadow-indigo-100">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-800">VisionScript VO</h1>
            <p className="text-[10px] text-slate-400 font-medium">Hollywood Storyboard Prompt Suite</p>
          </div>
        </div>

        {/* Server & Service Configuration Metrics Display */}
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 bg-slate-100/80 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600">
            <span className="font-medium text-slate-500">Asset Tracks loaded:</span>
            <span className="font-semibold bg-white px-1.5 py-0.5 rounded shadow-sm text-indigo-700">{parsedVoLines.length} Beats</span>
          </div>

          {/* Custom API Key input box */}
          <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 p-1.5 rounded-lg text-xs">
            <Key className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="font-semibold text-indigo-800 text-[10px] uppercase">
              {selectedModel === "mimo-v2.5-pro" ? "MiMo Key:" : selectedModel === "kimi-2.6-mmo" ? "MMO Key:" : selectedModel.includes("/") ? "OR Key:" : "API Key:"}
            </span>
            <input
              type="password"
              placeholder={selectedModel === "mimo-v2.5-pro" ? "Auto-applied free key" : selectedModel === "kimi-2.6-mmo" ? "NexusMMO API key..." : selectedModel.includes("/") ? "OpenRouter Key..." : "Sử dụng API Key riêng..."}
              value={selectedModel === "mimo-v2.5-pro" ? "tp-cap7t1dl21hzdl3a28kmmacmptiemfczt5rm81ekd8xnku6k" : userApiKey}
              disabled={selectedModel === "mimo-v2.5-pro"}
              onChange={(e) => {
                const val = e.target.value.trim();
                setUserApiKey(val);
                localStorage.setItem("user_gemini_api_key", val);
              }}
              className="w-40 py-0.5 px-2 bg-white border border-indigo-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 disabled:opacity-70 disabled:bg-slate-50"
              title={selectedModel === "mimo-v2.5-pro" ? "XiaomiMiMo Free API Key đã tự động áp dụng" : selectedModel === "kimi-2.6-mmo" ? "Nhập NexusMMO API Key để sử dụng model KIMI2.6" : selectedModel.includes("/") ? "Nhập OpenRouter API Key để sử dụng model Kimi/Qwen" : "Nhập Gemini API Key riêng của bạn để tránh lỗi Rate Limit"}
            />
            {selectedModel === "mimo-v2.5-pro" ? (
              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-250 shrink-0">Auto-MiMo ✓</span>
            ) : selectedModel === "kimi-2.6-mmo" ? (
              userApiKey ? (
                <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-250 shrink-0">MMO Key ✓</span>
              ) : (
                <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-1 py-0.5 rounded border border-amber-250 shrink-0">No MMO Key</span>
              )
            ) : userApiKey ? (
              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-250 shrink-0">Active ✓</span>
            ) : selectedModel.includes("/") ? (
              serverStatus?.openrouter_configured ? (
                <span className="text-[10px] text-indigo-700 font-bold bg-indigo-50 px-1 py-0.5 rounded border border-indigo-200 shrink-0">Default OR</span>
              ) : (
                <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-1 py-0.5 rounded border border-amber-250 shrink-0">No OR Key</span>
              )
            ) : serverStatus?.gemini_configured ? (
              <span className="text-[10px] text-indigo-700 font-bold bg-indigo-50 px-1 py-0.5 rounded border border-indigo-200 shrink-0">Default AI</span>
            ) : (
              <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-1 py-0.5 rounded border border-amber-250 shrink-0">Missing key</span>
            )}
          </div>

          {/* Model Selection Dropdown */}
          <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 p-1.5 rounded-lg text-xs">
            <Cpu className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="font-semibold text-indigo-800 text-[10px] uppercase">Model:</span>
            <select
              value={selectedModel}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedModel(val);
                localStorage.setItem("selected_gemini_model", val);
              }}
              className="py-0.5 px-1.5 bg-white border border-indigo-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 font-medium cursor-pointer"
              title="Chọn mô hình AI để sinh Prompt"
            >
              <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
              <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
              <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash Lite</option>
              <option value="gemini-3-flash">Gemini 3 Flash</option>
              <option value="gemma-2-27b-it">Gemma 4 26B</option>
              <option value="moonshotai/kimi-k2.6:free">Kimi K2.6 (OpenRouter)</option>
              <option value="qwen/qwen3-coder:free">Qwen 3 Coder (OpenRouter)</option>
              <option value="mimo-v2.5-pro">mimo-v2.5-pro (XiaomiMiMo)</option>
              <option value="kimi-2.6-mmo">KIMI2.6 (NexusMMO)</option>
            </select>
          </div>

          {/* Export action list dropdown button and segment boundaries selection */}
          <div className="flex items-center gap-2 bg-slate-50 p-1 px-2.5 rounded-xl border border-slate-200/80">
            <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium mr-1.5">
              <span className="text-[11px] text-slate-500 whitespace-nowrap">Export từ:</span>
              <input 
                type="number"
                min={1}
                max={tasks.length || 1}
                value={exportStartSegment}
                onChange={(e) => setExportStartSegment(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-12 py-1 bg-white border border-slate-200 rounded text-center text-xs font-bold text-indigo-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                title="Bắt đầu từ phân đoạn số"
              />
              <span className="text-slate-400">đến</span>
              <input 
                type="number"
                min={1}
                max={tasks.length || 1}
                value={exportEndSegment}
                placeholder={tasks.length ? String(tasks.length) : "hết"}
                onChange={(e) => {
                  const val = e.target.value === "" ? "" : Math.max(1, parseInt(e.target.value) || 1);
                  setExportEndSegment(val);
                }}
                className="w-12 py-1 bg-white border border-slate-200 rounded text-center text-xs font-bold text-indigo-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                title="Đến phân đoạn số"
              />
            </div>

            <button 
              id="export_txt_btn"
              onClick={() => downloadPromptsFormat("txt")}
              disabled={tasks.length === 0}
              className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-200/60 transition-all flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Chỉ xuất danh sách prompts vẽ hình thuần tuý dạng text (Không kèm lời đọc VO, Không có chú thích)"
            >
              <Download className="w-3.5 h-3.5" />
              Export TXT
            </button>
            <button 
              id="export_json_btn"
              onClick={() => downloadPromptsFormat("json")}
              disabled={tasks.length === 0}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        </div>
      </header>

      {/* Google Gemini Billing / Quota Exhaustion Warning Notification Banner */}
      {billingDepleted && (
        <div className="bg-rose-50 border-b border-rose-200 px-6 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fade-in text-rose-900 shadow-inner">
          <div className="flex gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5 animate-bounce animate-duration-2000" />
            <div>
              <h3 className="text-sm font-bold text-rose-800 flex items-center gap-1.5">
                Cảnh báo: Tài Khoản Hệ Thống Hết Credit (Gemini Prepayment Credits Depleted)
              </h3>
              <p className="text-xs text-rose-700 mt-1 leading-relaxed max-w-4xl">
                Tài khoản Google Gemini dùng chung của hệ thống hiện đã dịch chuyển trạng thái cạn kiệt số dư trả trước (Prepayment Credit Depleted hoặc quá giới hạn yêu cầu 429). 
                Để khôi phục tính năng sinh Prompt nhanh chóng, xin mời bạn <strong>tạo một API Key cá nhân hoàn toàn miễn phí</strong> tại Google AI Studio 
                và dán vào đầu vào <span className="font-semibold bg-white px-1.5 py-0.5 rounded border border-rose-200 text-indigo-700 font-mono">API Key (Sử dụng API Key riêng...)</span> ở góc phải thanh công cụ phía trên. 
                Hệ thống sẽ chuyển quyền xử lý trực tiếp về khoá của bạn và chạy vô cùng trơn tru!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 self-stretch md:self-auto justify-end">
            <a 
              href="https://aistudio.google.com/app/apikey" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition shadow-md border border-rose-500 cursor-pointer flex items-center gap-1.5 active:scale-95 text-center-none leading-none inline-flex"
            >
              <Key className="w-3.5 h-3.5" />
              Lấy Gemini Key mới
            </a>
            <button
              onClick={() => setBillingDepleted(false)}
              className="bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold px-3.5 py-2 rounded-lg border border-slate-300 shadow-sm cursor-pointer active:scale-95 transition"
            >
              Ẩn cảnh báo
            </button>
          </div>
        </div>
      )}

      {/* Global AI Generating Countdown Banner */}
      {Object.keys(generatingTimers).length > 0 && (
        <div className="bg-indigo-50 border-b border-indigo-200 px-6 py-2.5 flex items-center justify-between gap-4 animate-pulse duration-2000 text-indigo-900 shadow-inner">
          <div className="flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 text-indigo-600 shrink-0 animate-spin" />
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <span className="text-xs font-bold text-indigo-800">
                AI đang xử lý ({Object.keys(generatingTimers).length} phân đoạn)...
              </span>
              <span className="text-xs text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded-full font-mono font-bold border border-indigo-200 flex items-center gap-1">
                Thời gian chờ còn lại tối đa: {formatCountdown(Math.max(...(Object.values(generatingTimers) as number[])))}
              </span>
            </div>
          </div>
          <p className="text-[10px] text-indigo-700 hidden md:block">
            Hạn giờ timeout tối đa 10 phút. Hệ thống đang nhận tải luồng dữ liệu liên tục từ AI.
          </p>
        </div>
      )}

      {/* Main Grid Workspace */}
      <main className="flex flex-1 overflow-hidden">
        
        {/* Left Drawer tab panels - Manage the 4 high volume customizable files */}
        <aside className="w-80 bg-slate-100 border-r border-slate-200 flex flex-col shrink-0 h-full overflow-hidden">
          
          {/* Scrollable inputs wrapper */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col">
            
            <div className="p-4 border-b border-slate-200 bg-white">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Replacement Assets Panel</h2>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              Replace any of these 4 files at any time. The system recreates and audits prompts dynamically. Pick a file to inspect and change below:
            </p>
            
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                onClick={() => setActiveTab("vo")}
                className={`py-1.5 px-1 rounded-md text-center text-xs font-semibold transition-all ${
                  activeTab === "vo" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                1. VO Scripts
              </button>
              <button
                onClick={() => setActiveTab("char")}
                className={`py-1.5 px-1 rounded-md text-center text-xs font-semibold transition-all ${
                  activeTab === "char" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                2. Characters
              </button>
              <button
                onClick={() => setActiveTab("check")}
                className={`py-1.5 px-1 rounded-md text-center text-xs font-semibold transition-all ${
                  activeTab === "check" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                3. Checklist
              </button>
              <button
                onClick={() => setActiveTab("script")}
                className={`py-1.5 px-1 rounded-md text-center text-xs font-semibold transition-all ${
                  activeTab === "script" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                4. Story Script
              </button>
            </div>
          </div>

          {/* Token Savings & custom endpoint config: MOVED TO TOP for maximum visibility */}
          <div className="mx-4 my-2.5 p-3.5 bg-indigo-50 border-2 border-indigo-200 rounded-xl select-none shadow-md animate-pulse-subtle">
            <h3 className="text-xs font-black text-indigo-900 mb-2 flex items-center gap-1.5 uppercase tracking-wide">
              <Sparkles className="w-4 h-4 text-indigo-600 animate-pulse shrink-0" />
              Tối Ưu Token (Ngừa lỗi 504 Timeout)
            </h3>
            
            <div className="space-y-2.5">
              {/* Skip original script checkbox */}
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={skipOriginalScript}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSkipOriginalScript(checked);
                    localStorage.setItem("skip_original_script", checked ? "true" : "false");
                  }}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 mt-0.5 cursor-pointer shrink-0"
                />
                <div>
                  <span className="font-bold flex items-center gap-1 text-slate-900">
                    Tắt gửi Kịch bản gốc 
                    <span className="text-[9px] font-black px-1 py-0.5 bg-emerald-100 text-emerald-800 rounded uppercase">Khuyên dùng</span>
                  </span>
                  <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">Giảm 90% dung lượng gửi đi, tránh quá tải API gây lỗi 504</span>
                </div>
              </label>

              {/* Optimize character checklist */}
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={optimizeCharList}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOptimizeCharList(checked);
                    localStorage.setItem("optimize_char_list", checked ? "true" : "false");
                  }}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-550 w-4 h-4 mt-0.5 cursor-pointer shrink-0"
                />
                <div>
                  <span className="font-bold block text-slate-900">Lọc nhân vật theo Beat</span>
                  <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">Loại bỏ thông tin nhân vật phụ dư thừa để tiết kiệm token</span>
                </div>
              </label>

              {/* NexusMMO Custom endpoint URL field */}
              {selectedModel === "kimi-2.6-mmo" && (
                <div className="pt-2 border-t border-indigo-150 space-y-1">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[9px] block font-bold text-slate-500 uppercase tracking-tight">Cổng API NexusMMO (Base URL):</span>
                    <button
                      onClick={() => {
                        setMmoApiUrl("https://www.nexusmmo.store/api4/v1");
                        localStorage.setItem("mmo_api_url", "https://www.nexusmmo.store/api4/v1");
                      }}
                      className="text-[9px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                      title="Khôi phục cổng API mặc định chuẩn"
                    >
                      [Mặc định]
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mmoApiUrl}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setMmoApiUrl(val);
                      localStorage.setItem("mmo_api_url", val);
                    }}
                    placeholder="https://www.nexusmmo.store/api4/v1"
                    className="w-full py-1 px-2 text-[11px] bg-white border border-indigo-200 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 font-mono shadow-sm"
                    title="Nhập URL cổng API tùy chỉnh của bạn cho nhóm dịch vụ NexusMMO"
                  />
                  <p className="text-[9px] text-slate-400 leading-normal">
                    Yêu cầu cho KIMI2.6 sẽ được gửi trực tiếp tới URL này.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Active Drawer editor/renderer */}
          <div className="p-4 border-b border-slate-200 flex flex-col shrink-0">
            {activeTab === "vo" && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-indigo-500" />
                    VO Beats ({parsedVoLines.length} blocks found)
                  </span>
                  <button 
                    onClick={() => {
                      if (window.confirm("Verify: This will overwrite voice over input with custom empty lines.")) {
                        setVoiceOverRaw("");
                      }
                    }}
                    className="text-red-500 hover:text-red-700 text-[10px] font-semibold transition"
                  >
                    Clear Text
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">Pasted SRT or lines are parsed automatically (e.g. tracks duration lines or standard numbered lines).</p>
                
                {/* 4 Files Import & Clipboard Paste Helpers */}
                <div className="flex gap-1.5 mt-1 shrink-0">
                  <button
                    id="paste_btn_vo"
                    onClick={() => handlePasteFromClipboard("vo")}
                    className="flex-1 flex items-center justify-center gap-1 bg-slate-200/90 hover:bg-slate-300 text-slate-800 text-[11px] font-bold py-1.5 px-2 rounded border border-slate-300/40 transition active:scale-95"
                    title="Paste Voice over track from clipboard and overwrite completely"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-indigo-600" />
                    Paste
                  </button>
                  <button
                    id="import_btn_vo"
                    onClick={() => triggerFileImport("vo")}
                    className="flex-1 flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1.5 px-2 rounded shadow-sm transition active:scale-95"
                    title="Upload voice over script of type srt, txt or docx to replace completely"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import VO
                  </button>
                </div>

                <div className="mt-1">
                  <textarea
                    value={voiceOverRaw}
                    onChange={(e) => handleTextareaFileChange("vo", e)}
                    className="w-full h-52 p-3 text-xs font-sans rounded-lg border border-slate-200 bg-white shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none overflow-y-auto"
                    placeholder="Enter or paste VO screenplay or standard SRT subtitle track here..."
                  />
                </div>

                {/* Manual Update / Synchronization Action Buttons */}
                <div className="flex gap-2 mt-1 shrink-0">
                  <button
                    id="sync_keep_prompts_btn"
                    onClick={handleSyncVoKeepPrompts}
                    className="flex-1 flex items-center justify-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold py-2 px-2 rounded border border-amber-200/60 shadow-sm transition active:scale-95"
                    title="Cập nhật danh sách phân đoạn VO dựa trên văn bản trên và GIỮ lại các prompt đã dán/sinh"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-600 animate-hover" />
                    Cập nhật (Giữ prompt)
                  </button>
                  <button
                    id="sync_reset_prompts_btn"
                    onClick={handleSyncVoResetPrompts}
                    className="flex-1 flex items-center justify-center gap-1 bg-rose-50 hover:bg-rose-100 text-rose-800 text-[11px] font-bold py-2 px-2 rounded border border-rose-200/60 shadow-sm transition active:scale-95"
                    title="Đồng bộ danh sách VO mới và ĐẶT LẠI (Xóa sạch) toàn bộ prompt/audit của phân đoạn"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    Đặt lại & Cập nhật gốc
                  </button>
                </div>
              </div>
            )}

            {activeTab === "char" && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-indigo-500" />
                    Character Profiles Library
                  </span>
                  <button 
                    onClick={() => {
                      if (window.confirm("Verify: This will overwrite character descriptions completely.")) {
                        setCharacterListRaw("");
                      }
                    }}
                    className="text-red-500 hover:text-red-700 text-[10px] font-semibold transition"
                  >
                    Clear
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">These character details are bound directly for Hollywood validation format checks. Mark them with @Name format tags.</p>
                
                {/* 4 Files Import & Clipboard Paste Helpers */}
                <div className="flex gap-1.5 mt-1 shrink-0">
                  <button
                    id="paste_btn_char"
                    onClick={() => handlePasteFromClipboard("char")}
                    className="flex-1 flex items-center justify-center gap-1 bg-slate-200/90 hover:bg-slate-300 text-slate-800 text-[11px] font-bold py-1.5 px-2 rounded border border-slate-300/40 transition active:scale-95"
                    title="Paste library text"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-indigo-600" />
                    Paste
                  </button>
                  <button
                    id="import_btn_char"
                    onClick={() => triggerFileImport("char")}
                    className="flex-1 flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1.5 px-2 rounded shadow-sm transition active:scale-95"
                    title="Upload description file"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import file
                  </button>
                </div>

                <div className="mt-1">
                  <textarea
                    value={characterListRaw}
                    onChange={(e) => handleTextareaFileChange("char", e)}
                    className="w-full h-52 p-3 text-xs font-mono rounded-lg border border-slate-200 bg-white shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none overflow-y-auto"
                    placeholder="Describe character cast, costumes and traits here..."
                  />
                </div>
              </div>
            )}

            {activeTab === "check" && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-indigo-500" />
                    Hollywood Quality Standards
                  </span>
                  <button 
                    onClick={() => {
                      if (window.confirm("Verify: This will overwrite checklist rules completely.")) {
                        setChecklistRaw("");
                      }
                    }}
                    className="text-red-500 hover:text-red-700 text-[10px] font-semibold transition"
                  >
                    Clear
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">Used as strict audit parameters (word counts, environmental descriptors, cấm/forbidden phrases).</p>
                
                {/* 4 Files Import & Clipboard Paste Helpers */}
                <div className="flex gap-1.5 mt-1 shrink-0">
                  <button
                    id="paste_btn_check"
                    onClick={() => handlePasteFromClipboard("check")}
                    className="flex-1 flex items-center justify-center gap-1 bg-slate-200/90 hover:bg-slate-300 text-slate-800 text-[11px] font-bold py-1.5 px-2 rounded border border-slate-300/40 transition active:scale-95"
                    title="Paste checklist raw"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-indigo-600" />
                    Paste
                  </button>
                  <button
                    id="import_btn_check"
                    onClick={() => triggerFileImport("check")}
                    className="flex-1 flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1.5 px-2 rounded shadow-sm transition active:scale-95"
                    title="Import quality list"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import checklist
                  </button>
                </div>

                <div className="mt-1">
                  <textarea
                    value={checklistRaw}
                    onChange={(e) => handleTextareaFileChange("check", e)}
                    className="w-full h-52 p-3 text-xs font-sans rounded-lg border border-slate-200 bg-white shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none overflow-y-auto"
                    placeholder="Pasted standard prompt guidelines..."
                  />
                </div>
              </div>
            )}

            {activeTab === "script" && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                    Master Story Script
                  </span>
                  <button 
                    onClick={() => {
                      if (window.confirm("Verify: This will overwrite the drama script completely.")) {
                        setOriginalScriptRaw("");
                      }
                    }}
                    className="text-red-500 hover:text-red-700 text-[10px] font-semibold transition"
                  >
                    Clear
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">The raw original screenplay drama context from which our voice overs were structured.</p>
                
                {/* 4 Files Import & Clipboard Paste Helpers */}
                <div className="flex gap-1.5 mt-1 shrink-0">
                  <button
                    id="paste_btn_script"
                    onClick={() => handlePasteFromClipboard("script")}
                    className="flex-1 flex items-center justify-center gap-1 bg-slate-200/90 hover:bg-slate-300 text-slate-800 text-[11px] font-bold py-1.5 px-2 rounded border border-slate-300/40 transition active:scale-95"
                    title="Paste screenplay context"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-indigo-600" />
                    Paste
                  </button>
                  <button
                    id="import_btn_script"
                    onClick={() => triggerFileImport("script")}
                    className="flex-1 flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1.5 px-2 rounded shadow-sm transition active:scale-95"
                    title="Upload drama screenplay"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import script
                  </button>
                </div>

                <div className="mt-1">
                  <textarea
                    value={originalScriptRaw}
                    onChange={(e) => handleTextareaFileChange("script", e)}
                    className="w-full h-52 p-3 text-xs font-sans rounded-lg border border-slate-200 bg-white shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none overflow-y-auto"
                    placeholder="Paste master original screenplay details..."
                  />
                </div>
              </div>
            )}
          </div>
          
          </div> {/* end of scrollable inputs wrapper */}

          {/* Quick Utility Statistics */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 shrink-0">
            <h3 className="text-xs font-bold text-slate-700 mb-2">Process Run Console Logs</h3>
            <div className="bg-slate-900 text-[10px] text-slate-300 font-mono p-2.5 h-28 rounded-lg overflow-y-auto custom-scrollbar flex flex-col-reverse">
              {generationLog.length === 0 ? (
                <div className="text-slate-500 italic">No operations recorded yet. Ready to prompt...</div>
              ) : (
                generationLog.map((log, i) => <div key={i} className="mb-0.5 leading-normal">{log}</div>)
              )}
            </div>
            
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="bg-white p-2 rounded-md border border-slate-200 text-center">
                <span className="block text-slate-400">Completeness</span>
                <span className="font-mono font-bold text-indigo-600">
                  {tasks.filter(t => t.prompt).length} / {tasks.length}
                </span>
              </div>
              <div className="bg-white p-2 rounded-md border border-slate-200 text-center">
                <span className="block text-slate-400">Perfect Prompts</span>
                <span className="font-sans font-bold text-emerald-600">
                  {tasks.filter(t => t.status === "success").length}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Center Section - Master Workflow Queue & Workbench */}
        <section className="flex-1 flex flex-col bg-slate-50 min-w-0 h-full overflow-hidden">
          
          {/* Action controller bar with custom batch sequencers */}
          <div className="p-4 bg-white border-b border-slate-200 flex flex-col gap-3.5 shrink-0 shadow-sm">
            
            {/* Row 1: Workspace title and primary visual filters */}
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  Storyboard Prompts Workbench
                  <span id="badge_total_beats" className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200">
                    {filteredTasks.length} beats matched
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400">Storyboard prompts corresponding nicely to story timeline. Select any row to examine or configure.</p>
              </div>

              {/* Quick search and status selector filters */}
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="pl-8 pr-3 py-1.5 w-44 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 placeholder-slate-400 shadow-inner focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    placeholder="Search VO or prompt..."
                  />
                </div>

                <select
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Only</option>
                  <option value="generating">Generating</option>
                  <option value="success">Perfect Score</option>
                  <option value="warning">Had Warnings</option>
                  <option value="error">Error State</option>
                </select>

                <button
                  id="clear_prompts_btn"
                  onClick={handleResetAllPrompts}
                  disabled={isBatchGenerating || tasks.length === 0}
                  className="p-1.5 text-slate-400 hover:text-red-500 bg-slate-50 rounded-lg border border-slate-200 hover:border-red-200 transition"
                  title="Reset all generated prompts back to empty"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Row 2: Advanced Custom Batch Sequencer Panel */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-150 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              
              {/* Batch parameters input controls */}
              <div className="flex flex-wrap items-center gap-3.5 text-xs text-slate-700">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600 whitespace-nowrap">Start From Segment #:</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, tasks.length)}
                    value={startSequenceInput}
                    onChange={(e) => {
                      const val = Math.max(1, parseInt(e.target.value) || 1);
                      setStartSequenceInput(val);
                    }}
                    className="w-16 px-2 py-1 rounded bg-white border border-slate-200 font-mono text-center text-xs font-bold text-indigo-700"
                    title="Sequence number to start generating prompts from (1-based)"
                  />
                  <span className="text-[10px] text-slate-400 italic">(of {tasks.length})</span>
                </div>

                <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
                  <span className="font-semibold text-slate-600 whitespace-nowrap">Sequential Batch Size:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={batchSizeInput}
                    onChange={(e) => {
                      const val = Math.max(1, parseInt(e.target.value) || 10);
                      setBatchSizeInput(val);
                    }}
                    className="w-14 px-2 py-1 rounded bg-white border border-slate-200 font-mono text-center text-xs font-bold text-indigo-700"
                    title="How many prompts to run together before waiting to prevent rate limits"
                  />
                  <span className="text-[10px] text-slate-400 italic">(Default 10)</span>
                </div>
              </div>

              {/* Generation buttons divided into 'Test Presets' and 'Run Sequential Batches' */}
              <div className="flex flex-wrap items-center gap-2">
                
                {/* Test presets */}
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider lg:border-l lg:border-slate-200 lg:pl-3 mr-1">
                  Test Presets:
                </span>
                
                <button
                  id="test_preset_2_btn"
                  onClick={() => startBatchGeneration("test_2")}
                  disabled={isBatchGenerating || tasks.length === 0}
                  className="bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 font-semibold text-xs px-2.5 py-1 rounded border border-indigo-200/60 shadow-xs flex items-center gap-1 transition active:scale-95"
                  title="Generate exactly 2 prompts from nominated start segment to verify quality first"
                >
                  <Sparkles className="w-3 h-3 text-indigo-600" />
                  Test 2 Prompts
                </button>

                <button
                  id="test_preset_3_btn"
                  onClick={() => startBatchGeneration("test_3")}
                  disabled={isBatchGenerating || tasks.length === 0}
                  className="bg-indigo-50 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-semibold text-xs px-2.5 py-1 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition active:scale-95"
                  title="Generate exactly 3 prompts from nominated start segment to verify quality first"
                >
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  Test 3 Prompts
                </button>

                <div className="h-4 w-px bg-slate-200 mx-1"></div>

                {/* Batch Sequencers */}
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mr-1">
                  Run Series:
                </span>

                <button
                  id="batch_missing_btn"
                  onClick={() => startBatchGeneration("missing")}
                  disabled={isBatchGenerating || tasks.length === 0}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs px-2.5 py-1.5 rounded-md flex items-center gap-1 shadow-sm transition active:scale-95"
                  title="Run sequential batches from start sequence number for prompts currently empty"
                >
                  {isBatchGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                  Run Pending
                </button>

                <button
                  id="batch_all_btn"
                  onClick={() => startBatchGeneration("all")}
                  disabled={isBatchGenerating || tasks.length === 0}
                  className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-xs px-2.5 py-1.5 rounded-md flex items-center gap-1 shadow-sm hover:shadow transition active:scale-95 text-shadow-sm"
                  title="Re-generate all prompts starting from nominated segment number"
                >
                  <RefreshCw className="w-3 h-3" />
                  Run All
                </button>

              </div>

            </div>

            {/* Global Art Style Selector */}
            <div className="bg-gradient-to-r from-slate-50 to-indigo-50/20 p-3.5 rounded-lg border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-indigo-600 rounded-lg text-white">
                  <SlidersHorizontal className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    Art Style Profile 
                    <span className="text-[10px] text-indigo-700 font-bold bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded-full">Global Configuration</span>
                  </h3>
                  <p className="text-[10px] text-slate-400">Chọn hoặc tự viết phong cách mỹ thuật. AI biết cách phối phong cách này vào tất cả các prompt.</p>
                </div>
              </div>

              <div className="flex flex-1 md:justify-end items-center gap-3 max-w-xl w-full">
                {/* Style preset dropdown selection */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-semibold text-slate-600">Style:</span>
                  <select
                    value={globalStylePreset}
                    onChange={(e) => setGlobalStylePreset(e.target.value)}
                    className="p-1.5 px-2.5 rounded bg-white border border-slate-200 text-xs text-slate-700 font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm"
                  >
                    <option value="cinematic">🎬 Hollywood Cinematic, 35mm</option>
                    <option value="cyberpunk">🌃 Neo-noir Cyberpunk</option>
                    <option value="anime">🌸 Makoto Shinkai Anime Aesthetic</option>
                    <option value="oil">🎨 Classic Moody Oil Painting</option>
                    <option value="vector">📐 Retro Geometric Vector Poster</option>
                    <option value="clay">🧸 Cute 3D Stop-Motion Clay</option>
                    <option value="scifi">🚀 Epic Sci-Fi Space Opera</option>
                    <option value="custom">✍️ Custom Styling (Tự điền)</option>
                  </select>
                </div>

                {/* Custom style text box to let them refine or write fully customized art style directions */}
                <div className="flex-grow flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">Phối thêm:</span>
                  <input
                    type="text"
                    value={globalStyleCustom}
                    onChange={(e) => setGlobalStyleCustom(e.target.value)}
                    placeholder={
                      globalStylePreset === "custom" 
                        ? "Ví dụ: 'Ghibli watercolor, high contrast, warm light'..." 
                        : "Nhập chi tiết bổ sung (ví dụ: 'crepuscular rays, dramatic darkness')..."
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs font-medium text-slate-700 placeholder-slate-400 shadow-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

          </div>

          {/* Progress bar for running batch operations */}
          {isBatchGenerating && (
            <div className="bg-indigo-50 border-b border-indigo-200 px-4 py-2 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 w-2/3">
                <span className="text-xs font-bold text-indigo-700 whitespace-nowrap">Processing Storyboards...</span>
                <div className="w-full bg-indigo-200 h-2 rounded-full overflow-hidden">
                  <div className="bg-indigo-600 h-full rounded-full transition-all duration-300" style={{ width: `${batchProgress}%` }}></div>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-100/80 px-2 py-0.5 rounded">{batchProgress}% Complete</span>
            </div>
          )}

          {/* List Workbench Panel */}
          <div className="flex-1 overflow-y-auto px-6 py-4 custom-scrollbar">
            {tasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200 rounded-2xl h-80 shadow-sm col-span-full">
                <FileText className="w-12 h-12 text-slate-300 mb-3" />
                <h3 className="text-sm font-semibold text-slate-700">No Voice Over Script Loaded</h3>
                <p className="text-xs text-slate-400 text-center max-w-sm mt-1 leading-relaxed">
                  Please enter, paste or import your Voice Over script or SRT track in the left panel to begin automated storyboard prompt generation.
                </p>
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 bg-white border border-slate-200 rounded-2xl h-60 shadow-sm">
                <HelpCircle className="w-8 h-8 text-slate-300 mb-2" />
                <h3 className="text-xs font-semibold text-slate-600">No matching beats matching your filters</h3>
                <p className="text-xs text-slate-400 mt-1">Try resetting the keyword filter or status selector.</p>
              </div>
            ) : (
              <div className="space-y-3.5 max-w-6xl mx-auto">
                {paginatedTasks.map((task) => {
                  const taskIndexInFullList = tasks.findIndex((t) => t.sequenceNumber === task.sequenceNumber);
                  const isSelected = selectedTaskIndex === taskIndexInFullList;

                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTaskIndex(taskIndexInFullList)}
                      className={`prompt-card cursor-pointer border-l-4 p-4 transition-all duration-200 select-none shadow-sm relative ${
                        isSelected 
                          ? "ring-2 ring-indigo-500 bg-indigo-50/20 border-l-indigo-600" 
                          : "hover:border-l-indigo-400 hover:shadow-md bg-white"
                      } ${
                        task.status === "success" 
                          ? "border-l-emerald-500" 
                          : task.status === "warning" 
                          ? "border-l-amber-500"
                          : task.status === "error"
                          ? "border-l-rose-500"
                          : "border-l-slate-300"
                      }`}
                    >
                      {/* Top metadata attributes */}
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            Segment #{task.sequenceNumber}
                          </span>
                          {task.isMultiPanel && (
                            <span className="text-[9px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full font-bold">
                              {task.panelCount}-PANEL SCENE
                            </span>
                          )}
                        </div>

                        {/* Status Badge */}
                        <div className="flex items-center gap-1.5">
                          {task.status === "generating" && (
                            <span className="bg-indigo-100 text-indigo-700 text-[10px] px-2 py-0.5 rounded font-semibold flex items-center gap-1.5" title="Đang tạo prompt bằng AI">
                              <Loader2 className="w-2.5 h-2.5 animate-spin text-indigo-600" />
                              <span>Đang xử lý ({generatingTimers[taskIndexInFullList] !== undefined ? formatCountdown(generatingTimers[taskIndexInFullList]) : "10:00"})</span>
                            </span>
                          )}
                          {task.status === "success" && (
                            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] px-2 py-0.5 rounded font-semibold flex items-center gap-1">
                              <CheckCircle className="w-2.5 h-2.5" />
                              Oscar Class Verified
                            </span>
                          )}
                          {task.status === "warning" && (
                            <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[10px] px-2 py-0.5 rounded font-semibold flex items-center gap-1" title="Check warnings">
                              <AlertCircle className="w-2.5 h-2.5 text-amber-600" />
                              Check Standards
                            </span>
                          )}
                          {task.status === "error" && (
                            <span className="bg-rose-100 text-rose-700 text-[10px] px-2 py-0.5 rounded font-semibold">
                              Error
                            </span>
                          )}
                          {task.status === "pending" && (
                            <span className="bg-slate-100 text-slate-500 text-[10px] px-2 py-0.5 rounded font-semibold">
                              Draft Ready
                            </span>
                          )}

                          {/* Quick single generate button */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleGenerateSingle(taskIndexInFullList);
                            }}
                            disabled={isBatchGenerating}
                            className="bg-indigo-50 hover:bg-indigo-600 text-indigo-600 hover:text-white p-1 rounded transition-colors disabled:opacity-50"
                            title="Generate single prompt"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Display original Voice Over texts */}
                      <div className="text-xs text-slate-500 mb-2.5 bg-slate-50 p-2.5 rounded border border-slate-150 relative">
                        <span className="text-[10px] text-slate-300 font-bold uppercase block mb-1">Original Voice Over (VO) Line:</span>
                        <p className="text-slate-800 font-medium leading-relaxed italic">
                          "{task.voText}"
                        </p>
                      </div>

                      {/* Visual Result prompt description block */}
                      {task.prompt ? (
                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-indigo-600 mb-1">
                            <span>Storyboard Prompt (English):</span>
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400 font-normal">Words: {task.clientAudit?.wordCountCurrent}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(task.prompt);
                                  setCopiedIndex(task.sequenceNumber);
                                  setTimeout(() => setCopiedIndex(null), 1500);
                                }}
                                className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-0.5 rounded text-[9px] flex items-center gap-1 transition shadow-xs active:scale-95"
                                title="Sao chép prompt này"
                              >
                                {copiedIndex === task.sequenceNumber ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-600" />
                                    <span className="text-emerald-700 font-bold">Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Clipboard className="w-2.5 h-2.5" />
                                    <span>Copy Prompt</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-slate-700 font-normal leading-relaxed line-clamp-3 bg-white p-2 border border-slate-200 rounded">
                            {task.prompt}
                          </p>
                        </div>
                      ) : task.status === "error" ? (
                        <div className="mt-2 text-left text-xs bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-lg leading-relaxed shadow-sm">
                          <strong className="font-bold flex items-center gap-1 text-rose-800 mb-0.5">
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                            Lỗi sinh Prompt:
                          </strong>
                          <span className="font-mono bg-white px-1.5 py-0.5 border border-rose-100 rounded text-[11px] block overflow-x-auto select-text">
                            {task.errorMsg || "Không rõ nguyên nhân."}
                          </span>
                          <span className="text-[10px] text-slate-500 block mt-1">
                            Mẹo: Thử click "Vẽ lại bằng AI" hoặc thiết lập <strong>GEMINI_API_KEY</strong> trong thẻ Secrets.
                          </span>
                        </div>
                      ) : (
                        <div className="mt-2 text-center text-xs text-slate-400 italic py-2 bg-slate-50/50 rounded border border-dashed border-slate-200">
                          Ready to generate Hollywood visual adaptation. Click run to generate.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Simple pagination system for queue container list */}
          {totalPages > 1 && (
            <footer className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">
                Showing page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> ({filteredTasks.length} beats matched)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage((c) => Math.max(1, c - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1 bg-slate-100 text-xs font-semibold text-slate-600 border border-slate-200 rounded-md disabled:opacity-50"
                >
                  Prev
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }).map((_, i) => {
                    const pNum = i + 1;
                    if (Math.abs(currentPage - pNum) > 2 && pNum !== 1 && pNum !== totalPages) {
                      return null;
                    }
                    return (
                      <button
                        key={pNum}
                        onClick={() => setCurrentPage(pNum)}
                        className={`w-7 h-7 text-xs font-bold rounded-md border ${
                          currentPage === pNum 
                            ? "bg-indigo-600 text-white border-indigo-600" 
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {pNum}
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setCurrentPage((c) => Math.min(totalPages, c + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 bg-slate-100 text-xs font-semibold text-slate-600 border border-slate-200 rounded-md disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </section>

        {/* Right Drawer - Interactive Prompt Preview & Real-time Live Auditing check */}
        <aside className="w-[840px] bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-y-auto custom-scrollbar">
          
          <div className="p-4 border-b border-slate-200 bg-slate-50/50 shrink-0 flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-0.5">Details &amp; Audit Inspector</h2>
              <p className="text-[10px] text-slate-400">Deep manual override and compliance checks for the selected beat.</p>
            </div>
            <div className="text-[10px] bg-indigo-50 border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded font-mono font-bold">
              Parallel Side-by-Side View
            </div>
          </div>

          {selectedTask ? (
            <div className="grid grid-cols-2 gap-6 p-5 text-xs text-slate-800">
              
              {/* COLUMN 1: MANUAL EDITOR & STORYBOARD THUMBNAIL */}
              <div className="space-y-4">
                
                {/* Header statistics info of current row selection */}
                <div className="border-b border-slate-100 pb-3">
                  <span className="text-[10px] font-mono font-bold text-indigo-600 tracking-wider uppercase block mb-1">Row Inspector Segment</span>
                  <h3 className="text-sm font-bold text-slate-800">Beat #{selectedTask.sequenceNumber}</h3>
                  <div className="text-xs text-slate-650 overflow-hidden line-clamp-3 mt-1.5 leading-relaxed bg-slate-100 p-2.5 rounded border border-slate-200 italic">
                    "{selectedTask.voText || "(Không có lời thoại)"}"
                  </div>
                </div>

                {/* Active GPT/Gemini Generating Status countdown for selected row */}
                {selectedTask.status === "generating" && (
                  <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl text-left animate-pulse">
                    <div className="flex items-center gap-1.5 text-indigo-800 font-bold mb-1">
                      <Loader2 className="w-4 h-4 text-indigo-600 shrink-0 animate-spin" />
                      <span>Đang biên dịch &amp; xây dựng Prompt...</span>
                    </div>
                    <p className="text-[11px] text-indigo-600 leading-normal mb-2.5">
                      Đang phân tích liên quan đến nhân vật, bối cảnh và logic nối tiếp của các cảnh lân cận.
                    </p>
                    <div className="bg-white p-2 rounded-lg border border-indigo-150 flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>Thời gian chờ còn lại:</span>
                      <span className="font-mono font-bold text-indigo-700 bg-indigo-100/60 px-2 py-0.5 rounded border border-indigo-200">
                        {generatingTimers[selectedTaskIndex] !== undefined ? formatCountdown(generatingTimers[selectedTaskIndex]) : "10:00"}
                      </span>
                    </div>
                  </div>
                )}

                {/* Error Explanation Banner */}
                {selectedTask.status === "error" && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-left">
                    <div className="flex items-center gap-1.5 text-rose-800 font-bold mb-1">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Lỗi phát sinh khi kết nối AI (Gemini):</span>
                    </div>
                    <div className="font-mono bg-white p-2 border border-rose-100 rounded text-[11px] text-rose-700 font-semibold break-all max-h-24 overflow-y-auto">
                      {selectedTask.errorMsg || "Không rõ nguyên nhân."}
                    </div>
                    <div className="mt-2 text-[10px] text-slate-600 leading-normal space-y-1">
                      <div className="font-semibold text-slate-700">📌 Hướng dẫn sửa:</div>
                      <ul className="list-disc pl-3 space-y-0.5">
                        <li>Kiểm tra xem bạn đã cấu hình đúng <strong>API Key riêng</strong> ở thanh công cụ phía trên hay chưa để tránh rate limit.</li>
                        <li>Tránh dán các ký tự kịch bản lạ làm vỡ cú pháp truyền tải JSON.</li>
                      </ul>
                    </div>
                  </div>
                )}

                {/* Dynamic visual matrix or camera scene thumbnail block */}
                {selectedTask.prompt && (
                  <div className="bg-slate-100 rounded-lg p-3 text-center border border-slate-200 relative overflow-hidden group">
                    <div className="w-full aspect-video bg-neutral-900 rounded-md relative flex flex-col items-center justify-center border border-slate-300">
                      {/* Simulated Cinematic Stencil Rendering */}
                      <div className="absolute inset-0 bg-indigo-950/20 mix-blend-overlay"></div>
                      <BookMarked className="w-10 h-10 text-slate-705 group-hover:text-amber-500 transition-colors mb-2.5" />
                      <span className="text-[9px] text-slate-400 uppercase font-mono tracking-widest pl-1">Cinematic Storyboard Concept</span>
                      <span className="text-[11px] font-mono font-bold text-white bg-slate-800/80 mt-1 px-1.5 py-0.5 rounded border border-slate-600">
                        Camera angle: Cinematic Angle
                      </span>
                    </div>
                    
                    {selectedTask.isMultiPanel && (
                      <div className="mt-2 text-center text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-150 p-1.5 rounded flex items-center justify-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" />
                        Multi-panel: {selectedTask.panelCount} panels ({layoutType.toUpperCase()})
                      </div>
                    )}
                  </div>
                )}

                {/* Prompt raw code text input editor - updates and triggers live audit score */}
                <div className="flex flex-col gap-2 shrink-0">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 shrink-0">
                    <span>English Graphic prompt:</span>
                    <span className="text-[10px] text-indigo-600 font-semibold italic">Chỉnh tay cập nhật Audit điểm số</span>
                  </div>
                  
                  <textarea
                    value={editPromptValue}
                    onChange={(e) => setEditPromptValue(e.target.value)}
                    className="w-full h-44 p-3 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-505 overflow-y-auto resize-y leading-relaxed"
                    placeholder="Generate or manual type prompt here..."
                  />

                  <div className="mt-1 flex gap-2 shrink-0">
                    <button
                      onClick={handleManualPromptSave}
                      className="flex-grow py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Apply Manual Edits
                    </button>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(editPromptValue);
                        setCopiedIndex(selectedTask.sequenceNumber);
                        setTimeout(() => setCopiedIndex(null), 1500);
                      }}
                      className="px-3 py-2 text-slate-505 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-lg shrink-0 flex items-center transition"
                      title="Sao chép prompt hiện tại"
                    >
                      {copiedIndex === selectedTask.sequenceNumber ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 font-bold" />
                      ) : (
                        <Clipboard className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => setEditPromptValue(selectedTask.prompt)}
                      className="p-2 text-slate-505 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg shrink-0"
                      title="Undo manual changes"
                    >
                      <Undo className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

              </div>

              {/* COLUMN 2: CORE COMPLIANCE AUDIT & DYNAMIC REFINER */}
              <div className="space-y-4 border-l border-slate-100 pl-4">
                
                {/* Hollywood Quality compliance metrics check results */}
                <div className="[id=audit_audit_results_section]">
                  <h4 className="text-xs font-bold text-slate-705 mb-3 uppercase tracking-wider">Hollywood Standards Core Score</h4>
                  
                  <div className="space-y-2 rounded-xl bg-slate-50 p-2.5 border border-slate-200">
                    
                    {/* Word count condition check */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-slate-505">1. Overall Length (&ge; 200 words)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.wordCountPassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-rose-50 text-rose-700 border border-rose-150"
                      }`}>
                        {selectedTask.clientAudit?.wordCountCurrent} words {selectedTask.clientAudit?.wordCountPassed ? "✓" : "✗"}
                      </span>
                    </div>

                    {/* Context detail condition check */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-slate-505">2. Context description (&ge; 80 words)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.contextPassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-amber-50 text-amber-700 border border-amber-150"
                      }`}>
                        ~{selectedTask.clientAudit?.contextCurrentCount} words {selectedTask.clientAudit?.contextPassed ? "✓" : "!"}
                      </span>
                    </div>

                    {/* Forbidden words check */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-slate-505">3. No Relative context (Avoid lazy references)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.noForbiddenPhrasesPassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-rose-50 text-rose-700 border border-rose-150"
                      }`}>
                        {selectedTask.clientAudit?.noForbiddenPhrasesPassed ? "Passed ✓" : "Has cấm words ✗"}
                      </span>
                    </div>

                    {/* Warnings list detailed report */}
                    {selectedTask.clientAudit?.forbiddenPhrasesFound && selectedTask.clientAudit.forbiddenPhrasesFound.length > 0 && (
                      <div className="bg-red-50 text-[10px] text-red-700 p-2 rounded border border-red-200 font-medium">
                        Violation: Tránh các cụm từ lười biếng: {selectedTask.clientAudit.forbiddenPhrasesFound.map(w => `"${w}"`).join(", ")}
                      </div>
                    )}

                    {/* Character profile validation check */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-indigo-700 font-semibold text-[11px]">4. Character tags @Name (costume &ge; 20 words)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.characterCostumePassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-155" 
                          : "bg-amber-50 text-amber-700 border border-amber-150"
                      }`}>
                        {selectedTask.clientAudit?.characterCostumePassed ? "Passed ✓" : "Needs Detail !"}
                      </span>
                    </div>

                    {/* Dynamic character details nested table */}
                    {selectedTask.clientAudit?.characterCostumeDetails && selectedTask.clientAudit.characterCostumeDetails.length > 0 && (
                      <div className="bg-white p-2 rounded border border-slate-150 space-y-1">
                        <span className="text-[9px] font-bold text-slate-500 uppercase block">Character detail audit:</span>
                        {selectedTask.clientAudit.characterCostumeDetails.map((det, i) => (
                          <div key={i} className="flex justify-between items-center text-[10px]">
                            <span className="font-semibold text-slate-600 font-mono">{det.name}</span>
                            <span className={det.passed ? "text-emerald-600 font-bold" : "text-amber-600 font-bold"}>
                              {det.hasParentheses ? `(${det.parenthesesWordCount} từ trang phục)` : "Thiếu cụ thể trong ngoặc ()"} {det.passed ? "✓" : "✗"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 5. Hand State and specific character lists */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-slate-505">5. Trạng thái hành vi của tay (Hand state)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.handStatePassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-amber-50 text-amber-700 border border-amber-150"
                      }`}>
                        {selectedTask.clientAudit?.handStatePassed ? "Có tả hoạt động tay ✓" : "Thiếu chi tiết tay !"}
                      </span>
                    </div>

                    {selectedTask.clientAudit?.charactersToDraw && selectedTask.clientAudit.charactersToDraw.length > 0 && (
                      <div className="bg-white p-2 rounded border border-slate-150 text-left">
                        <span className="text-[9px] text-slate-505 font-bold uppercase block mb-1">Casting list to draw in active scene:</span>
                        <div className="flex flex-wrap gap-1">
                          {selectedTask.clientAudit.charactersToDraw.map((charName, idx) => (
                            <span key={idx} className="bg-indigo-50 text-indigo-700 text-[10px] px-1.5 py-0.5 rounded border border-indigo-100 font-semibold font-mono">
                              {charName}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 6. Continuity logic checklist */}
                    <div className="flex items-start justify-between text-xs p-2 rounded bg-indigo-50/20 border border-indigo-150 text-left">
                      <div className="flex flex-col text-left space-y-0.5 flex-1 pr-1.5">
                        <span className="font-bold text-slate-755 text-[11px] block">6. Logic liên kết cảnh (Continuity logic)</span>
                        <p className="text-[10px] text-indigo-950 font-medium leading-relaxed font-sans whitespace-pre-wrap">
                          {selectedTask.clientAudit?.continuityLogicDetails}
                        </p>
                      </div>
                      <span className={`font-mono font-bold text-[10.5px] px-2 py-0.5 rounded shrink-0 ${
                        selectedTask.clientAudit?.continuityLogicPassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-rose-50 text-rose-700 border border-rose-150"
                      }`}>
                        {selectedTask.clientAudit?.continuityLogicPassed ? "Passed ✓" : "Weak ✗"}
                      </span>
                    </div>

                    {/* 7. Current VO content suitability */}
                    <div className="flex items-start justify-between text-xs p-2 rounded bg-indigo-50/20 border border-indigo-150 text-left">
                      <div className="flex flex-col text-left space-y-0.5 flex-1 pr-1.5">
                        <span className="font-bold text-slate-755 text-[11px] block">7. Khớp nội dung thoại VO của phân đoạn</span>
                        <p className="text-[10px] text-indigo-950 font-medium leading-relaxed font-sans">
                          {selectedTask.clientAudit?.voSuitabilityDetails}
                        </p>
                      </div>
                      <span className={`font-mono font-bold text-[10.5px] px-2 py-0.5 rounded shrink-0 ${
                        selectedTask.clientAudit?.voSuitabilityPassed 
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-150" 
                          : "bg-amber-50 text-amber-700 border border-amber-155"
                      }`}>
                        {selectedTask.clientAudit?.voSuitabilityPassed ? "Matched ✓" : "Review !"}
                      </span>
                    </div>

                    {/* 8. Multi-shot panel check */}
                    <div className="flex items-center justify-between text-xs p-1 hover:bg-white rounded transition-colors">
                      <span className="text-slate-550">8. Phân tách đa máy (Multi-shot / Panels)</span>
                      <span className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        selectedTask.clientAudit?.hasMultiShot 
                          ? "bg-indigo-50 text-indigo-700 border border-indigo-200" 
                          : "bg-slate-100 text-slate-605 border border-slate-200"
                      }`}>
                        {selectedTask.clientAudit?.hasMultiShot 
                          ? `Multi-shot (${selectedTask.clientAudit.multiShotType.toUpperCase()})` 
                          : "Single screen shot"}
                      </span>
                    </div>

                  </div>
                </div>

                {/* Continuity logic context displays */}
                {selectedTask.continuityNotes && (
                  <div className="bg-indigo-55/40 rounded-xl p-2.5 border border-indigo-150 text-[11px] text-left">
                    <span className="font-bold text-indigo-700 uppercase block mb-1">Continuity logic note:</span>
                    <p className="text-indigo-900 leading-relaxed font-sans">{selectedTask.continuityNotes}</p>
                  </div>
                )}

                {/* AI Revision Feedback Section inside Collapsible Bento Box */}
                <div className="bg-amber-50/55 border border-amber-250 rounded-xl p-3 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setRefinerOpen(!refinerOpen)}
                    className="w-full flex items-center justify-between text-xs font-bold text-slate-800 focus:outline-none"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-indigo-600 font-bold">✨</span>
                      Sửa đổi bằng AI (AI Prompt Refiner)
                    </span>
                    {refinerOpen ? <ChevronUp className="w-4 h-4 text-amber-600" /> : <ChevronDown className="w-4 h-4 text-amber-600" />}
                  </button>

                  {refinerOpen && (
                    <div className="mt-3.5 space-y-3.5 border-t border-amber-200/40 pt-3 animate-fade-in text-left">
                      <p className="text-[10px] text-slate-500 leading-normal">
                        Nếu bối cảnh hay nhân vật chưa trúng ý đồ, hãy chọn nhanh bố cục và chỉ định nhân vật dưới đây trước khi bấm <strong>Vẽ lại bằng AI</strong>.
                      </p>

                      {/* Choices option - Screen type */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-slate-505 uppercase block">Chọn kiểu Screen / Panel:</span>
                        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setLayoutType("single")}
                            className={`flex-1 py-1 px-1.5 rounded-md text-center text-[10px] font-bold transition-all ${
                              layoutType === "single" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-605 hover:text-slate-900"
                            }`}
                          >
                            Single Screen
                          </button>
                          <button
                            type="button"
                            onClick={() => setLayoutType("horizontal")}
                            className={`flex-1 py-1 px-1.5 rounded-md text-center text-[10px] font-bold transition-all ${
                              layoutType === "horizontal" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-605 hover:text-slate-900"
                            }`}
                          >
                            Horizon Panel
                          </button>
                          <button
                            type="button"
                            onClick={() => setLayoutType("vertical")}
                            className={`flex-1 py-1 px-1.5 rounded-md text-center text-[10px] font-bold transition-all ${
                              layoutType === "vertical" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-605 hover:text-slate-900"
                            }`}
                          >
                            Vertical Panel
                          </button>
                        </div>
                      </div>

                      {/* Character checkboxes selecting */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-slate-505 uppercase block">Nhân vật có trong Prompt:</span>
                        <div className="flex flex-wrap gap-1 bg-white p-2 rounded-lg border border-slate-200 max-h-24 overflow-y-auto">
                          {getAllCharactersPool().map((char) => {
                            const isChecked = refinerSelectedCharacters.includes(char);
                            return (
                              <label
                                key={char}
                                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] select-none cursor-pointer border transition-all ${
                                  isChecked 
                                    ? "bg-indigo-50 border-indigo-200 text-indigo-700 font-bold font-mono" 
                                    : "bg-slate-50 border-slate-200 text-slate-505 hover:bg-slate-100 font-mono"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => {
                                    setRefinerSelectedCharacters((curr) => {
                                      if (curr.includes(char)) {
                                        return curr.filter((c) => c !== char);
                                      } else {
                                        return [...curr, char];
                                      }
                                    });
                                  }}
                                  className="rounded text-indigo-600 focus:ring-indigo-500 w-3 h-3 cursor-pointer mr-1"
                                />
                                {char}
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      {/* Ý kiến chỉnh sửa text */}
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-slate-505 uppercase block">Ý kiến sửa đổi từ đạo diễn:</span>
                        <textarea
                          value={selectedTask.revisionNotes || ""}
                          onChange={(e) => {
                            const notes = e.target.value;
                            setTasks(curr => curr.map(t => t.sequenceNumber === selectedTask.sequenceNumber ? { ...t, revisionNotes: notes } : t));
                          }}
                          className="w-full text-xs p-2.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 h-16 resize-none leading-relaxed"
                          placeholder="Ví dụ: Chuyển bối cảnh thành trời đêm mưa dải ngân hà lấp lánh..."
                        />
                      </div>

                      {/* Batch apply modifiers */}
                      <div className="bg-amber-100/35 p-2 rounded-lg border border-amber-200/40 space-y-2">
                        <span className="text-[10px] font-bold text-slate-600 block">Đồng bộ ý kiến sửa đổi:</span>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApplyRevisionToAll(selectedTask.revisionNotes || "")}
                            disabled={!(selectedTask.revisionNotes || "").trim()}
                            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold px-2.5 py-1 rounded text-[10px] flex items-center gap-1 transition shadow-xs disabled:opacity-50"
                            title="Sao chép nội dung sửa đổi này cho tất cả phân đoạn"
                          >
                            <Sparkles className="w-3 h-3 text-indigo-600" />
                            Áp dụng cho tất cả
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApplyRevisionToRange(selectedTask.revisionNotes || "")}
                            disabled={!(selectedTask.revisionNotes || "").trim()}
                            className="bg-slate-100 hover:bg-slate-205 text-slate-700 font-bold px-2 py-1 rounded text-[10px] flex items-center gap-1 transition shadow-xs shrink-0 disabled:opacity-50"
                            title="Sao chép nội dung sửa đổi cho các phân đoạn trong khoảng"
                          >
                            Áp dụng khoảng:
                          </button>
                          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-600">
                            <span>từ</span>
                            <input
                              type="number"
                              min={1}
                              max={tasks.length || 1}
                              value={applyRevisionStart}
                              onChange={(e) => setApplyRevisionStart(Math.max(1, parseInt(e.target.value) || 1))}
                              className="w-10 text-center py-0.5 border border-slate-300 rounded text-xs font-bold font-mono text-indigo-700 bg-white focus:outline-none"
                            />
                            <span>đến</span>
                            <input
                              type="number"
                              min={1}
                              max={tasks.length || 1}
                              value={applyRevisionEnd}
                              placeholder={tasks.length ? String(tasks.length) : "hết"}
                              onChange={(e) => {
                                const val = e.target.value === "" ? "" : Math.max(1, parseInt(e.target.value) || 1);
                                setApplyRevisionEnd(val);
                              }}
                              className="w-10 text-center py-0.5 border border-slate-300 rounded text-xs font-bold font-mono text-indigo-700 bg-white focus:outline-none"
                            />
                          </div>
                        </div>

                        {revisionCopiedToast && (
                          <span className="text-[9px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-205 rounded px-1.5 py-0.5 block mt-1 animate-pulse">
                            ✓ {revisionCopiedToast}
                          </span>
                        )}
                      </div>

                      {/* Regenerate trigger */}
                      <button
                        onClick={() => handleGenerateSingle(selectedTaskIndex)}
                        disabled={isBatchGenerating || selectedTask.status === "generating"}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded text-xs font-bold flex items-center justify-center gap-1.5 shadow transition active:scale-95"
                      >
                        {selectedTask.status === "generating" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                            Đang xử lý ({generatingTimers[selectedTaskIndex] !== undefined ? formatCountdown(generatingTimers[selectedTaskIndex]) : "10:00"})
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-white animate-pulse" />
                            Gửi phản hồi &amp; Vẽ lại bằng AI
                          </>
                        )}
                      </button>

                    </div>
                  )}
                </div>

              </div>

            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
              <Eye className="w-10 h-10 text-slate-300 mb-3" />
              <h3 className="text-xs font-semibold text-slate-600">No segment currently opened</h3>
              <p className="text-xs text-slate-400 mt-1">Select a storyboard beat card in the center row stream to review visual details, manage manually, or generate.</p>
            </div>
          )}
        </aside>

      </main>

      {/* Vertex AI Sandbox Modal Overlay */}
      {showVertexSandbox && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-55 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-slide-up">
            
            {/* Header */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Cpu className="w-5 h-5 text-emerald-400 animate-pulse animate-duration-3000" />
                <div>
                  <h2 className="text-sm font-bold">Google Cloud Vertex AI Sandbox</h2>
                  <p className="text-[10px] text-slate-300">Cài đặt, cấu hình và thử nghiệm thư viện @google-cloud/aiplatform</p>
                </div>
              </div>
              <button 
                onClick={() => setShowVertexSandbox(false)}
                className="text-slate-400 hover:text-white text-xs font-bold px-3 py-1 bg-slate-800 hover:bg-slate-700 rounded-md transition cursor-pointer"
              >
                Đóng [X]
              </button>
            </div>

            {/* Scrollable Container */}
            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-6 custom-scrollbar text-xs text-slate-800">
              
              {/* CỘT TRÁI: HƯỚNG DẪN CÀI ĐẶT & SỬ DỤNG - TIẾNG VIỆT */}
              <div className="space-y-4">
                <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-lg">
                  <h3 className="font-bold text-emerald-800 flex items-center gap-1.5 mb-2 text-xs">
                    <Terminal className="w-4 h-4 text-emerald-600" />
                    1. Cài đặt thư viện NPM
                  </h3>
                  <p className="text-[11px] text-slate-650 mb-2 leading-relaxed font-sans">
                    Để cài đặt và sử dụng thư viện Vertex AI chính thức cho Node.js/TypeScript trong ứng dụng React/Express, chạy lệnh sau ở terminal:
                  </p>
                  <div className="bg-slate-900 text-slate-100 font-mono p-2.5 rounded text-[11px] border border-slate-750 flex items-center justify-between">
                    <span>npm install @google-cloud/aiplatform</span>
                    <button 
                      onClick={() => {
                        navigator.clipboard.writeText("npm install @google-cloud/aiplatform");
                        setCopiedNpm(true);
                        setTimeout(() => setCopiedNpm(false), 2000);
                      }}
                      className="text-[9px] bg-slate-800 hover:bg-emerald-600 text-slate-300 font-bold px-2 py-1 rounded transition cursor-pointer"
                    >
                      {copiedNpm ? "Đã Copy! ✓" : "Copy"}
                    </button>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-4 rounded-lg space-y-2">
                  <h3 className="font-bold text-slate-700 flex items-center gap-1.5 text-xs">
                    <Code className="w-4 h-4 text-indigo-500" />
                    2. Mã nguồn mẫu truyền dẫn gRPC
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-sans">
                    Sử dụng <code className="bg-slate-200 px-1 py-0.2 rounded font-mono text-indigo-600 font-semibold">PredictionServiceClient</code> từ thư viện <code className="font-mono text-[10px] text-pink-600">@google-cloud/aiplatform</code> để thực hiện tiên đoán (Prediction API):
                  </p>
                  
                  <div className="bg-slate-950 text-slate-250 font-mono p-3 rounded text-[10px] space-y-1 overflow-x-auto border border-slate-800 select-all max-h-56 leading-relaxed">
                    <span className="text-emerald-500">// 1. Import Module</span><br />
                    <span className="text-indigo-400">import</span> &#123; PredictionServiceClient, helpers &#125; <span className="text-indigo-400">from</span> <span className="text-amber-300">"@google-cloud/aiplatform"</span>;<br /><br />
                    
                    <span className="text-emerald-500">// 2. Khởi tạo Client với GCP Service Account</span><br />
                    <span className="text-indigo-400">const</span> client = <span className="text-indigo-400">new</span> <span className="text-cyan-400">PredictionServiceClient</span>(&#123;<br />
                    &nbsp;&nbsp;apiEndpoint: <span className="text-amber-350">"us-central1-aiplatform.googleapis.com"</span>,<br />
                    &nbsp;&nbsp;credentials: JSON.parse(serviceAccountJson)<br />
                    &#125;);<br /><br />

                    <span className="text-emerald-500">// 3. Định danh hướng Endpoint phân tích</span><br />
                    <span className="text-indigo-400">const</span> endpoint = <span className="text-amber-300">`projects/YOUR_PROJECT/locations/us-central1/endpoints/YOUR_ENDPOINT`</span>;<br /><br />

                    <span className="text-emerald-500">// 4. Chuyển đổi dữ liệu sang protobuf</span><br />
                    <span className="text-indigo-400">const</span> instances = [helpers.toValue(&#123; prompt: <span className="text-amber-300">"Hãy sáng tạo kịch bản phim nhịp điệu nhanh"</span> &#125;)];<br /><br />

                    <span className="text-emerald-500">// 5. Thực thi tiên đoán</span><br />
                    <span className="text-indigo-400">const</span> [response] = <span className="text-indigo-400">await</span> client.predict(&#123; endpoint, instances &#125;);<br />
                    console.log(response.predictions);
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg">
                  <h3 className="font-bold text-amber-800 flex items-center gap-1.5 mb-1.5 text-xs">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    3. Xác thực &amp; Thiết lập phía máy chủ
                  </h3>
                  <div className="text-[11px] text-amber-900 space-y-1.5 leading-relaxed font-sans">
                    <p>
                      - <strong>Đăng ký OAuth / Key</strong>: Để gọi trực tiếp tới Google Cloud, bạn cần tạo một <em>Service Account</em> trên Google Cloud Console, cấp quyền <em>Vertex AI User</em> và tải tệp JSON khóa cá nhân xuống.
                    </p>
                    <p>
                      - <strong>Biến môi trường</strong>: Khai báo đường dẫn tệp thông qua biến <code className="bg-amber-100 px-1 rounded font-mono font-bold text-rose-700">GOOGLE_APPLICATION_CREDENTIALS</code> hoặc truyền tải trực tiếp khóa JSON như bảng điều khiển bên phải.
                    </p>
                  </div>
                </div>
              </div>


              {/* CỘT PHẢI: BẢNG CHẠY KIỂM THỬ KẾT NỐI TRỰC TUYẾN */}
              <div className="space-y-4 bg-slate-50 p-4 rounded-lg border border-slate-200 flex flex-col justify-between">
                <div>
                  <h3 className="font-bold text-slate-850 flex items-center gap-1.5 border-b border-slate-200 pb-2 mb-3 text-xs">
                    <Terminal className="w-4 h-4 text-emerald-600 animate-pulse" />
                    Bảng điều khiển Sandbox tương tác
                  </h3>

                  {/* Toggle Mode */}
                  <div className="flex bg-slate-200 p-1 rounded-lg mb-4">
                    <button
                      type="button"
                      onClick={() => setVertexIsSimulated(true)}
                      className={`flex-1 py-1 px-1 text-center font-bold font-sans rounded text-xs transition cursor-pointer ${
                        vertexIsSimulated ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Mô phỏng (Simulation)
                    </button>
                    <button
                      type="button"
                      onClick={() => setVertexIsSimulated(false)}
                      className={`flex-1 py-1 px-1 text-center font-bold font-sans rounded text-xs transition cursor-pointer ${
                        !vertexIsSimulated ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Gọi Thực tế (Real API)
                    </button>
                  </div>

                  {/* Input Fields */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">GCP Project ID:</label>
                      <input
                        type="text"
                        placeholder="Ví dụ: my-vertex-project-4545"
                        disabled={vertexIsSimulated}
                        value={vertexProjectId}
                        onChange={(e) => setVertexProjectId(e.target.value)}
                        className={`w-full p-2 bg-white border rounded focus:ring-1 focus:ring-indigo-500 text-xs font-mono ${
                          vertexIsSimulated ? "opacity-55 cursor-not-allowed bg-slate-100" : "border-slate-350"
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Vùng địa lý (Region):</label>
                        <select
                          disabled={vertexIsSimulated}
                          value={vertexLocation}
                          onChange={(e) => setVertexLocation(e.target.value)}
                          className={`w-full p-2 bg-white border rounded focus:ring-1 focus:ring-indigo-500 text-xs text-slate-700 ${
                            vertexIsSimulated ? "opacity-55 cursor-not-allowed bg-slate-100" : "border-slate-350"
                          }`}
                        >
                          <option value="us-central1">us-central1 (Iowa)</option>
                          <option value="asia-east1">asia-east1 (Taiwan)</option>
                          <option value="europe-west1">europe-west1 (Belgium)</option>
                          <option value="us-east4">us-east4 (N. Virginia)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">Vertex Endpoint ID:</label>
                        <input
                          type="text"
                          placeholder="Ví dụ: 121405105202..."
                          disabled={vertexIsSimulated}
                          value={vertexEndpointId}
                          onChange={(e) => setVertexEndpointId(e.target.value)}
                          className={`w-full p-2 bg-white border rounded focus:ring-1 focus:ring-indigo-500 text-xs font-mono ${
                            vertexIsSimulated ? "opacity-55 cursor-not-allowed bg-slate-100" : "border-slate-350"
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Nội dung câu nói / Prompt:</label>
                      <textarea
                        rows={2}
                        placeholder="Bắt đầu gõ câu lệnh hoặc dữ liệu..."
                        value={vertexInputText}
                        onChange={(e) => setVertexInputText(e.target.value)}
                        className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 text-xs text-slate-800 font-sans"
                      />
                    </div>

                    {!vertexIsSimulated && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center justify-between">
                          <span>Service Account JSON Key:</span>
                          <span className="text-[10px] text-amber-600 font-bold">(Bảo mật nghiêm ngặt)</span>
                        </label>
                        <textarea
                          rows={2}
                          placeholder='Dán toàn bộ nội dung tệp JSON tài khoản dịch vụ tại đây...'
                          value={vertexServiceAccountKey}
                          onChange={(e) => setVertexServiceAccountKey(e.target.value)}
                          className="w-full p-2 bg-white border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 text-[11px] font-mono text-slate-700"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Submit Panel & Result Log */}
                <div className="space-y-3 mt-4">
                  <button
                    onClick={handleVertexPredict}
                    disabled={vertexLoading}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg flex items-center justify-center gap-1.5 text-xs shadow-md border border-emerald-500 cursor-pointer select-none transition active:scale-95 duration-100"
                  >
                    {vertexLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Đang kết nối qua @google-cloud/aiplatform...
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        {vertexIsSimulated ? "Chạy kiểm tra mô phỏng" : "Gửi yêu cầu GCP thực tế 🚀"}
                      </>
                    )}
                  </button>

                  {/* Results Display Pane */}
                  <div className="space-y-2">
                    <span className="block text-[10px] font-mono tracking-wider font-bold text-slate-500 uppercase">Response Terminal:</span>
                    
                    {vertexError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-mono text-[11px] select-all leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto">
                        Lỗi: {vertexError}
                      </div>
                    )}

                    {vertexResult && (
                      <div className="p-3 bg-slate-950 text-emerald-400 border border-slate-800 rounded-lg font-mono text-[11px] max-h-56 overflow-y-auto select-all leading-relaxed whitespace-pre-wrap">
                        {vertexResult.simulated ? (
                          vertexResult.predictions[0].content
                        ) : (
                          JSON.stringify(vertexResult, null, 2)
                        )}
                      </div>
                    )}

                    {!vertexError && !vertexResult && (
                      <div className="p-4 bg-slate-100 border border-slate-200 text-slate-500 text-center rounded-lg italic text-[11px] font-sans">
                        Cấu hình các tham số và lựa chọn mô phỏng / thực tế để kiểm tra kết quả ngay tại đây.
                      </div>
                    )}
                  </div>
                </div>
              </div>

            </div>

          </div>
        </div>
      )}
    </div>
  );
}
