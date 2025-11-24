declare module "openai" {
  export default class OpenAI {
    constructor(options: { apiKey: string; baseURL?: string });
    chat: {
      completions: {
        create(input: {
          model: string;
          temperature?: number;
          messages: Array<{ role: string; content: string }>;
          response_format?: { type: string };
        }): Promise<{
          choices: Array<{
            message?: { content?: string | null };
          }>;
        }>;
      };
    };
    embeddings: {
      create(input: {
        model: string;
        input: string | string[];
      }): Promise<{
        data: Array<{ embedding: number[] }>;
      }>;
    };
  }
}
