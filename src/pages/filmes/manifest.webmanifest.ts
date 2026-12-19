import type { APIRoute } from 'astro';
import { withBase } from '../../config/site';

export const GET: APIRoute = () => {
  const manifest = {
    id: withBase('/filmes/'),
    name: 'Tela Quente',
    short_name: 'Tela Quente',
    start_url: `${withBase('/filmes/')}?aba=semana`,
    scope: withBase('/filmes'),
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    icons: [
      { src: withBase('/filmes/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: withBase('/filmes/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: withBase('/filmes/icon-maskable-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
};
