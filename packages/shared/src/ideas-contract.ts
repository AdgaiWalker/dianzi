export const IDEA_SOURCE_TYPES = [
  'observation',
  'workflow_efficiency',
  'pain_point',
  'random_spark',
  'tooling',
] as const;

export type IdeaSourceType = (typeof IDEA_SOURCE_TYPES)[number] | (string & {});

export type IdeaVisibility = 'public' | 'private';

export type IdeaStatus = 'thinking' | 'waiting_response' | 'collaborating' | 'archived';

export type IdeaSortOrder = 'latest' | 'gravity';

export const IDEA_REACTION_TYPES = ['need', 'interesting', 'can_help', 'want_join'] as const;
export type IdeaReactionType = (typeof IDEA_REACTION_TYPES)[number];

export const IDEA_RESPONSE_TYPES = ['discussion', 'solution', 'risk', 'validation', 'resource'] as const;
export type IdeaResponseType = (typeof IDEA_RESPONSE_TYPES)[number];

export type IdeaEdgeType = 'tag_similarity' | 'discussion_link';

export interface IdeaAiStructure {
  sourceScene?: string | null;
  problem: string;
  targetUsers: string;
  possibleSolutions: string[];
  validationSteps: string[];
  risks: string[];
  aiModel?: string | null;
}

export interface IdeaStructureRecord {
  id: number;
  ideaId: number;
  structuredTitle: string | null;
  oneSentence: string | null;
  sourceScene: string | null;
  problem: string | null;
  targetUsers: string | null;
  possibleSolutions: string[];
  validationSteps: string[];
  risks: string[];
  tags: string[];
  aiModel: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface IdeaReactionRecord {
  id: number;
  ideaId: number;
  userId: number;
  reactionType: string;
  createdAt: string | Date;
}

export interface IdeaResponseRecord {
  id: number;
  ideaId: number;
  userId: number;
  responseType: string;
  content: string;
  linkedIdeaId: number | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface IdeaEdgeRecord {
  id: number;
  sourceIdeaId: number;
  targetIdeaId: number;
  edgeType: string;
  score: number;
  reason: string | null;
  createdAt: string | Date;
}

export interface IdeaRecord {
  id: number;
  userId: number | null;
  rawInput: string;
  title: string | null;
  summary: string | null;
  sourceType: string;
  visibility: IdeaVisibility | string;
  status: IdeaStatus | string;
  allowCollaboration: boolean;
  gravityScore: number;
  safetyStatus: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface IdeaListItem extends IdeaRecord {
  tags: string[];
  aiStructure?: IdeaAiStructure;
}

export interface IdeaReactionSummary {
  total: number;
  byType: Record<string, number>;
}

export interface IdeaDetailRecord extends IdeaRecord {
  structure: IdeaStructureRecord | null;
  tags: string[];
  aiStructure?: IdeaAiStructure;
  reactions: IdeaReactionRecord[];
  reactionSummary: IdeaReactionSummary;
  responses: IdeaResponseRecord[];
  edges: IdeaEdgeRecord[];
}

export interface CreateIdeaRequest {
  rawInput: string;
  sourceType: string;
  visibility?: IdeaVisibility;
  allowCollaboration?: boolean;
}

export interface RefineIdeaResponse {
  title: string;
  summary: string;
  sourceScene: string;
  problem: string;
  targetUsers: string;
  solutions: string[];
  validationSteps: string[];
  risks: string[];
  tags: string[];
}

export interface RefineIdeaResult {
  ideaId: number;
  title: string;
  summary: string;
  sourceScene: string;
  aiModel: string;
  tags: string[];
  aiStructure: IdeaAiStructure;
}

export interface ListIdeasQuery {
  sort?: IdeaSortOrder | string;
  tag?: string;
  limit?: number;
  offset?: number;
}

export interface ListIdeasResponse {
  items: IdeaListItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface CreateIdeaReactionRequest {
  reaction_type: IdeaReactionType | string;
}

export interface IdeaReactionToggleResult {
  action: 'added' | 'removed';
  ideaId: number;
  userId: number;
  reactionType: IdeaReactionType;
  reaction: IdeaReactionRecord | null;
  gravityScore: number;
  reactionCount: number;
}

export interface CreateIdeaResponseRequest {
  response_type: IdeaResponseType | string;
  content: string;
  linked_idea_id?: number;
}

export function isIdeaReactionType(value: unknown): value is IdeaReactionType {
  return typeof value === 'string' && (IDEA_REACTION_TYPES as readonly string[]).includes(value);
}

export function isIdeaResponseType(value: unknown): value is IdeaResponseType {
  return typeof value === 'string' && (IDEA_RESPONSE_TYPES as readonly string[]).includes(value);
}
