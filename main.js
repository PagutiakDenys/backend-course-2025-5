// main.js
const http = require('http');
const fs = require('fs').promises; 
const path = require('path');
const { Command } = require('commander');
const superagent = require('superagent'); 

const program = new Command();

program
  .option('-h, --host <type>', 'адреса сервера')
  .option('-p, --port <type>', 'порт сервера')
  .option('-с, --cache <type>', 'шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

if (!options.host || !options.port || !options.cache) {
  console.error('Помилка: Не задано всі обов\'язкові параметри (host, port, cache).');
  program.help(); 
  process.exit(1);
}

const { host, port, cache: cacheDir } = options;

async function setupCacheDir() {
  try {
    await fs.mkdir(cacheDir, { recursive: true }); 
    console.log(`Директорія кешу готова: ${cacheDir}`);
  } catch (error) {
    console.error(`Помилка при створенні директорії кешу: ${error.message}`);
    process.exit(1);
  }
}

const server = http.createServer(requestHandler); 

async function main() {
  await setupCacheDir();

  server.listen(port, host, () => {
    console.log(`Сервер запущено на http://${host}:${port}`);
    console.log(`Кеш зберігається у: ${path.resolve(cacheDir)}`);
  });
}

async function requestHandler(req, res) {
  const { method, url } = req;
  
  const codeMatch = url.match(/^\/(\d{3})$/);

  if (!codeMatch) {
    res.writeHead(400); 
    return res.end('Невірний URL. Очікується /XXX, де XXX - 3-значний HTTP код.');
  }

  const statusCode = codeMatch[1];
  const filePath = path.join(cacheDir, `${statusCode}.jpeg`);

  try {
    switch (method) {
      case 'GET': {
        try {
          const data = await fs.readFile(filePath);
          
          console.log(`[Cache HIT] ${statusCode}`);
          res.writeHead(200, { 'Content-Type': 'image/jpeg' });
          res.end(data);

        } catch (error) {
          
          if (error.code === 'ENOENT') {
            console.log(`[Cache MISS] ${statusCode}`);
            const catUrl = `https://http.cat/${statusCode}`;
            
            try {
              const httpCatResponse = await superagent.get(catUrl);
              const imageData = httpCatResponse.body;

              res.writeHead(200, { 'Content-Type': 'image/jpeg' });
              res.end(imageData);

              fs.writeFile(filePath, imageData).catch(err => {
                console.error(`(Не критично) Помилка запису в кеш: ${err.message}`);
              });

            } catch (proxyError) {
              console.error(`Помилка запиту до http.cat: ${proxyError.message}`);
              res.writeHead(404);
              res.end('Not Found (from http.cat)');
            }
          } else {
            throw error; 
          }
        }
        break;
      }

      case 'PUT': {
        const chunks = [];
        for await (const chunk of req) {
          chunks.push(chunk);
        }
        const body = Buffer.concat(chunks);

        await fs.writeFile(filePath, body);
        res.writeHead(201); 
        res.end('Created');
        break;
      }

      case 'DELETE': {
        try {
          await fs.unlink(filePath);
          res.writeHead(200); 
          res.end('OK');
        } catch (error) {
          if (error.code === 'ENOENT') {
            res.writeHead(404); 
            res.end('Not Found (cannot delete)');
          } else {
            throw error;
          }
        }
        break;
      }

      default:
        res.writeHead(405); 
        res.end('Method Not Allowed');
    }
  } catch (error) {
    console.error('Внутрішня помилка сервера:', error);
    res.writeHead(500);
    res.end('Internal Server Error');
  }
}

main();