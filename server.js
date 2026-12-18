const http = require('node:http');

const home = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Title Factory</title>
<style>
  body { margin: 0; padding: 24px 16px; font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #fff; }
  main { max-width: 640px; margin: 0 auto; }
  h1 { margin: 0 0 8px; font-size: 28px; }
  p { margin: 0; }
</style>
</head>
<body>
<main>
<h1>Title Factory</h1>
<p>No files yet.</p>
</main>
</body>
</html>
`;

http.createServer((request, response) => {
  const found = request.method === 'GET' && new URL(request.url, 'http://localhost').pathname === '/';
  response.writeHead(found ? 200 : 404, { 'content-type': found ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8' });
  response.end(found ? home : 'Not found. Go to / for Title Factory.\n');
}).listen(process.env.PORT || 3000, '127.0.0.1');
