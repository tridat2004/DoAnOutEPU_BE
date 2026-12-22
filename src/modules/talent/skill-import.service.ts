import { HttpException, Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import { AppErrors } from '../../common/exceptions/exception';
import { TalentService } from './talent.service';
import { SkillCategory, normalizeCategory, normalizeSkillName } from './skill-catalog.policy';

export const SKILL_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const SKILL_IMPORT_ALLOWED_FILE = /\.(pdf|docx|txt)$/i;
const CATALOG_LIMIT = 1000;
const MAX_SUGGESTIONS = 50;
const MAX_NEW_SUGGESTIONS = 40;
const MAX_EVIDENCE = 200;

export type SkillSuggestion = { skillId: string; level: number; evidence?: string };
/** A skill the CV supports that is not in the catalog yet. It is only created if the user confirms it. */
export type NewSkillSuggestion = {
  name: string;
  category: SkillCategory;
  level: number;
  evidence?: string;
};
export type ImportResult = { skills: SkillSuggestion[]; newSkills: NewSkillSuggestion[] };
const evidenceOf = (value: unknown) =>
  typeof value === 'string' && value.trim()
    ? { evidence: value.trim().slice(0, MAX_EVIDENCE) }
    : {};
type ImportPayload = { text: string } | { filename: string; content: string };
type CatalogEntry = { id: string; name: string; aliases?: string[] };
type UploadedCv = { originalname: string; size: number; buffer: Buffer };
type UpstreamError = { detail?: unknown };

/**
 * Parser messages the AI service may return on 413/422. Only these known texts
 * reach the user. Anything else (stack traces, pydantic errors, proxy pages)
 * falls back to the generic "unreadable CV" message.
 */
const KNOWN_PARSER_MESSAGES = new Set([
  'Choose a file up to 5 MB.',
  'Choose PDF, DOCX or UTF-8 TXT.',
  'Invalid PDF.',
  'Use an unencrypted PDF or paste the CV text.',
  'Use a CV with at most 30 pages.',
  'Use at most 12,000 characters of CV text.',
  'PDF is too complex. Paste the CV text instead.',
  'Document is too complex. Paste the CV text instead.',
  'Document took too long to read. Paste the CV text instead.',
  'No readable CV text found. Paste the CV text instead; scanned PDFs need OCR.',
]);

/** Returns sanitized suggestions, or null if the AI output does not match the catalog that was sent. */
export function validateSuggestions(
  raw: unknown,
  sentCatalog: CatalogEntry[],
): SkillSuggestion[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_SUGGESTIONS) return null;
  const allowed = new Set(sentCatalog.map((c) => c.id));
  const seen = new Set<string>();
  for (const s of raw) {
    if (typeof s !== 'object' || s === null) return null;
    const { skillId, level } = s as Record<string, unknown>;
    if (typeof skillId !== 'string' || !allowed.has(skillId) || seen.has(skillId)) return null;
    if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 5) return null;
    seen.add(skillId);
  }
  return (raw as SkillSuggestion[]).map(({ skillId, level, evidence }) => ({
    skillId,
    level,
    ...evidenceOf(evidence),
  }));
}

/**
 * Sanitizes skills proposed outside the catalog. Bad items are dropped rather than failing the whole import:
 * names must look like a skill, must not already exist in the catalog (the AI service maps those to matches),
 * and are de-duplicated.
 */
export function sanitizeNewSkills(raw: unknown, sentCatalog: CatalogEntry[]): NewSkillSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set<string>();
  for (const entry of sentCatalog) {
    known.add(entry.name.toLowerCase());
    for (const alias of entry.aliases ?? []) known.add(alias.toLowerCase());
  }
  const result: NewSkillSuggestion[] = [];
  for (const item of raw.slice(0, MAX_NEW_SUGGESTIONS * 2)) {
    if (typeof item !== 'object' || item === null) continue;
    const { name: rawName, category, level, evidence } = item as Record<string, unknown>;
    const name = normalizeSkillName(rawName);
    if (!name || known.has(name.toLowerCase())) continue;
    if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 5) continue;
    known.add(name.toLowerCase());
    result.push({
      name,
      category: normalizeCategory(category),
      level: level as number,
      ...evidenceOf(evidence),
    });
    if (result.length === MAX_NEW_SUGGESTIONS) break;
  }
  return result;
}

/** Maps any upstream failure to a fixed, user-safe AppException. Upstream detail is never forwarded except via the allowlist. */
export function mapSkillImportError(error: unknown): HttpException {
  if (error instanceof HttpException) return error;
  if (!isAxiosError(error)) return AppErrors.skillImport.unavailable();
  const status = error.response?.status ?? 0;
  const detail = (error.response?.data as UpstreamError | undefined)?.detail;
  if (status === 413 || status === 422) {
    return AppErrors.skillImport.unreadableCv(
      typeof detail === 'string' && KNOWN_PARSER_MESSAGES.has(detail) ? detail : undefined,
    );
  }
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || status === 504)
    return AppErrors.skillImport.timeout();
  if (status === 429) return AppErrors.skillImport.busy();
  if (status === 502) return AppErrors.skillImport.invalidResult();
  return AppErrors.skillImport.unavailable();
}

@Injectable()
export class SkillImportService {
  private readonly logger = new Logger(SkillImportService.name);

  constructor(
    private readonly http: HttpService,
    private readonly talent: TalentService,
  ) {}

  fromText(text: string) {
    return this.extract({ text }, false);
  }

  fromFile(file: UploadedCv | undefined) {
    if (
      !file ||
      !SKILL_IMPORT_ALLOWED_FILE.test(file.originalname) ||
      file.size > SKILL_IMPORT_MAX_FILE_BYTES
    ) {
      throw AppErrors.skillImport.invalidFile();
    }
    return this.extract(
      { filename: file.originalname, content: file.buffer.toString('base64') },
      true,
    );
  }

  private async extract(payload: ImportPayload, isFile: boolean): Promise<ImportResult> {
    const baseUrl = process.env.AI_AGENT_BASE_URL?.replace(/\/$/, '');
    if (!baseUrl) throw AppErrors.skillImport.notConfigured();

    // Validate against exactly what the AI was given, not the full catalog.
    const catalog: CatalogEntry[] = (await this.talent.catalog())
      .slice(0, CATALOG_LIMIT)
      .map(({ id, name, aliases }) => ({ id, name, aliases }));

    let raw: unknown;
    let rawNew: unknown;
    try {
      const response = await firstValueFrom(
        this.http.post<{ skills?: unknown; newSkills?: unknown }>(
          `${baseUrl}/api/v1/skills-extract${isFile ? '-file' : ''}`,
          { ...payload, catalog },
          { timeout: 75000, maxContentLength: 300000 },
        ),
      );
      raw = response.data?.skills;
      rawNew = response.data?.newSkills;
    } catch (error) {
      this.logUpstream(error);
      throw mapSkillImportError(error);
    }

    const skills = validateSuggestions(raw, catalog);
    if (!skills) {
      this.logger.warn('AI skill import returned suggestions outside the sent catalog or schema');
      throw AppErrors.skillImport.invalidResult();
    }
    return { skills, newSkills: sanitizeNewSkills(rawNew, catalog) };
  }

  private logUpstream(error: unknown) {
    if (!isAxiosError(error)) {
      this.logger.error(
        'Skill import failed',
        error instanceof Error ? error.stack : String(error),
      );
      return;
    }
    const detail = (error.response?.data as UpstreamError | undefined)?.detail;
    this.logger.warn(
      `Skill import upstream error: status=${error.response?.status ?? 'none'} code=${error.code ?? 'none'} detail=${
        typeof detail === 'string'
          ? detail.slice(0, 500)
          : JSON.stringify(detail ?? null).slice(0, 500)
      }`,
    );
  }
}
