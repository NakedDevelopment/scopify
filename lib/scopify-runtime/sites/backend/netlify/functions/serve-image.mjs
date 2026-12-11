// Public GET/HEAD /img/{contactId}/{hero|p1|p2|p3}.{ext}
// Bytes come from the shared blob store. The migration gate does not
// apply to this function name. See lib/scopify-runtime/images.cjs.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { handleImageRequest } = require(path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../images.cjs',
));

export default async (req) => handleImageRequest(req);

export const config = {
  path: '/img/:contactId/:file',
};
