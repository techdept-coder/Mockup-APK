import createClient, { type ClientOptions } from 'openapi-fetch';
import type { components, operations, paths } from './schema.gen';

export type { components, operations, paths };

export type Schemas = components['schemas'];
export type AuthSession = Schemas['AuthSessionDto'];
export type ApiError = Schemas['ErrorResponseDto'];

export const createApiClient = (options: ClientOptions) =>
  createClient<paths>(options);

export type ApiClient = ReturnType<typeof createApiClient>;
