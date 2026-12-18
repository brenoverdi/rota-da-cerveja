export const getAllowedOrigins = (frontendUrl?: string): string[] =>
  (frontendUrl || process.env.FRONTEND_URL || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(origin => {
      // Rejeite valores concatenados por engano com outras variáveis do ambiente.
      try {
        const url = new URL(origin);
        return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
      } catch {
        return false;
      }
    });
