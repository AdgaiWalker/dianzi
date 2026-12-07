import { app } from "../packages/server/src/app";

const handle = (request: Request): Response | Promise<Response> => app.fetch(request);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;

export default app;
