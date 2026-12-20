import { createApiApp } from './_router.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
