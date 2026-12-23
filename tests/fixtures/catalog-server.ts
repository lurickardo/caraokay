// Catálogo falso para o e2e: um índice com uma música e o .txt servido com atraso, para a barra
// de download aparecer. Simula o jsDelivr frio. Em /usdb/, um USDB falso (senha "certa", busca vazia)
// para o login obrigatório da tela inicial.
const DIR = `${import.meta.dir}/catalog`;
Bun.serve({
  port: 3901,
  idleTimeout: 60,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/usdb/' && req.method === 'POST') {
      const form = await req.formData();
      if (form.get('pass') !== 'certa') return new Response('Login or Password invalid');
      return new Response('ok', { headers: { 'set-cookie': 'PHPSESSID=e2e; path=/' } });
    }
    if (path === '/usdb/index.php') {
      if (!req.headers.get('cookie')?.includes('PHPSESSID=e2e'))
        return new Response('You are not logged in.');
      return new Response('<table></table>');
    }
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
