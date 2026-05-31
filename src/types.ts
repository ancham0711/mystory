/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface AuditReport {
  wordCount: number;
  contextWordCount: number;
  charactersUsed: string[];
  hasCostumeDescription: boolean;
  hasHandStates: boolean;
  hasForbiddenPhrases: boolean;
}

export interface ClientAuditReport {
  isPassed: boolean;
  wordCountPassed: boolean;
  wordCountCurrent: number;
  contextPassed: boolean;
  contextCurrentCount: number;
  noForbiddenPhrasesPassed: boolean;
  forbiddenPhrasesFound: string[];
  characterCostumePassed: boolean;
  characterCostumeDetails: Array<{
    name: string;
    hasParentheses: boolean;
    parenthesesWordCount: number;
    passed: boolean;
  }>;
  continuityLogicPassed: boolean;
  continuityLogicDetails: string;
  voSuitabilityPassed: boolean;
  voSuitabilityDetails: string;
  handStatePassed: boolean;
  charactersToDraw: string[];
  hasMultiShot: boolean;
  multiShotType: "horizontal" | "vertical" | "none";
}

export interface VoBeatTask {
  id: string | number;
  sequenceNumber: number;
  voText: string;
  prompt: string;
  status: "pending" | "generating" | "success" | "warning" | "error";
  errorMsg?: string;
  isMultiPanel?: boolean;
  panelCount?: number;
  continuityNotes?: string;
  auditReport?: AuditReport;
  clientAudit?: ClientAuditReport;
  revisionNotes?: string;
}

export interface ProjectSettings {
  characterList: string;
  checklist: string;
  originalScript: string;
}
