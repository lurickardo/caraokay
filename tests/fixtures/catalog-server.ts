// Catálogo falso para o e2e: um índice com uma música e o .txt servido com atraso, para a barra
// de download aparecer. Simula o jsDelivr frio.
const DIR = `${import.meta.dir}/catalog`;
Bun.serve({
  port: 3901,
  idleTimeout: 60,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/index.json') {
      return Response.json([
        {
          id: 'e2e-baixar',
          title: 'Teste Download',
          artist: 'E2E',
          video: 'E8gmARGvPlI',
          language: ['Portuguese'],
          year: '2026',
          shortId: 9001,
          duration: 20,
        },
      ]);
    }
    if (path === '/e2e-baixar.txt') {
      await Bun.sleep(2500);
      return new Response(Bun.file(`${DIR}/e2e-baixar.txt`));
    }
    return new Response('404', { status: 404 });
  },
});
