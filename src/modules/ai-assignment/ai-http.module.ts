import { HttpModule } from '@nestjs/axios';

/** HTTP client for the AI service. Sends the shared key when one is configured. */
export const AiHttpModule = HttpModule.registerAsync({
  useFactory: () => {
    const key = process.env.AI_SERVICE_API_KEY;
    return { headers: key ? { 'X-API-Key': key } : {} };
  },
});
