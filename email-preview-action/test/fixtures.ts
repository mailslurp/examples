// Recorded result shapes shared by the tests.
import type { DevicePreviewTargetDto, EmailAuditAnalysisResult } from 'mailslurp-client';

export function target(overrides: Partial<DevicePreviewTargetDto>): DevicePreviewTargetDto {
  return {
    id: 't1', runId: 'r1', creditCost: 1, provider: 'native', clientProfile: 'outlook_classic', platform: 'windows',
    colorScheme: 'light', status: 'READY' as DevicePreviewTargetDto['status'], failureCode: null, primaryScreenshotId: 's1',
    createdAt: new Date(), updatedAt: new Date(), ...overrides,
  };
}

export function analysis(overrides: Partial<EmailAuditAnalysisResult>): EmailAuditAnalysisResult {
  return {
    status: 'HEALTHY' as EmailAuditAnalysisResult['status'], healthScore: 96, totalChecks: 10, passingChecks: 10, failingChecks: 0,
    detectedLinks: 2, checkedLinks: 2, detectedImages: 0, checkedImages: 0, linkIssueCount: 0, imageIssueCount: 0,
    spellingIssueCount: 0, brokenLinks: [], brokenImages: [], spellingIssues: [], compatibilityWarningCount: 0,
    compatibilityNotSupportedCount: 0, compatibilityUnknownCount: 0, htmlErrorCount: 0, htmlWarningCount: 0, htmlInfoCount: 0,
    reputationFailureCount: 0, attachmentMentionIssueCount: 0, externalCheckSkippedCount: 0, insights: [], ...overrides,
  };
}
