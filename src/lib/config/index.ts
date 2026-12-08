import userConfig from '../../../cms.config';
import { applyRepoFallback, mergeConfig, type CmsConfig } from './schema';

const resolved = mergeConfig(userConfig);
applyRepoFallback(resolved, __CK_REPOSITORY__);

export const config: CmsConfig = resolved;
export type { CmsConfig } from './schema';
