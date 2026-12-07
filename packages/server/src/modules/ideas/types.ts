import type {
  CreateIdeaRequest,
  IdeaAiStructure,
  RefineIdeaResponse,
} from "@dianzi/shared";

export type CreateIdeaInput = CreateIdeaRequest;
export type { RefineIdeaResponse };

export interface SaveStructuredIdeaInput {
  title: string;
  summary: string;
  sourceScene: string;
  aiModel: string;
  tags: string[];
  aiStructure: IdeaAiStructure;
}
