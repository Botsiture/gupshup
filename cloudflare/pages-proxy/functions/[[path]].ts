interface Env {
  PIXORA_BACKEND: Fetcher;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  return context.env.PIXORA_BACKEND.fetch(context.request);
};
