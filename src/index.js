
import { Resvg } from "@cf-wasm/resvg/workerd";
import { parseGIF, decompressFrames } from "gifuct-js";
import { GIFEncoder, quantize, applyPalette } from "gifenc";

const CHANNEL_ID = "1551431646086168647";
const GIF_FILE = "/upzone_venda_animada-1.gif";

const WIDTH = 1536;
const HEIGHT = 784;

function escapeXML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function getDiscordName(cliente, token) {
  const response = await fetch(
    `https://discord.com/api/v10/users/${cliente}`,
    {
      headers: {
        Authorization: `Bot ${token}`
      }
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.message || "Não consegui buscar o nome do cliente."
    );
  }

  return data.global_name || data.username;
}

async function createOverlay(cliente, produto, dias, valor) {
  const clientSize = Math.min(
    42,
    Math.max(22, 420 / Math.max(cliente.length, 1) * 1.65)
  );

  const productSize = Math.min(
    40,
    Math.max(23, 410 / Math.max(produto.length, 1) * 1.65)
  );

  const priceSize = Math.min(
    60,
    Math.max(35, 300 / Math.max(valor.length, 1) * 1.65)
  );

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg"
       width="${WIDTH}" height="${HEIGHT}"
       viewBox="0 0 ${WIDTH} ${HEIGHT}">

    <!-- Área do nome do cliente -->
    <rect x="101" y="385" width="450" height="75"
          rx="5" fill="#03152b"/>

    <text x="112" y="432"
          font-family="Arial, sans-serif"
          font-size="${clientSize}"
          font-weight="bold"
          fill="#f3f7ff">${escapeXML(cliente)}</text>

    <!-- Área do produto -->
    <rect x="1000" y="386" width="440" height="55"
          rx="5" fill="#03152b"/>

    <text x="1014" y="430"
          font-family="Arial, sans-serif"
          font-size="${productSize}"
          font-weight="bold"
          fill="#f3f7ff">${escapeXML(produto)}</text>

    <!-- Duração -->
    <rect x="1000" y="442" width="350" height="43"
          rx="4" fill="#03152b"/>

    <text x="1015" y="472"
          font-family="Arial, sans-serif"
          font-size="28"
          fill="#c8d9eb">${escapeXML(dias)} dias</text>

    <!-- Valor pago -->
    <rect x="690" y="584" width="350" height="82"
          rx="5" fill="#03152b"/>

    <text x="710" y="645"
          font-family="Arial, sans-serif"
          font-size="${priceSize}"
          font-weight="bold"
          fill="#00baff">${escapeXML(valor)}</text>

  </svg>`;

  const renderer = await Resvg.async(svg);
  const rendered = renderer.render();

  return rendered.pixels;
}

function drawPatch(canvas, frame) {
  const { left, top, width, height } = frame.dims;
  const patch = frame.patch;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4;
      const target = ((top + y) * WIDTH + left + x) * 4;

      const alpha = patch[source + 3];

      if (alpha === 0) continue;

      if (alpha === 255) {
        canvas[target] = patch[source];
        canvas[target + 1] = patch[source + 1];
        canvas[target + 2] = patch[source + 2];
        canvas[target + 3] = 255;
      } else {
        const a = alpha / 255;
        const oldA = canvas[target + 3] / 255;
        const outA = a + oldA * (1 - a);

        if (outA === 0) continue;

        canvas[target] =
          (patch[source] * a +
            canvas[target] * oldA * (1 - a)) / outA;

        canvas[target + 1] =
          (patch[source + 1] * a +
            canvas[target + 1] * oldA * (1 - a)) / outA;

        canvas[target + 2] =
          (patch[source + 2] * a +
            canvas[target + 2] * oldA * (1 - a)) / outA;

        canvas[target + 3] = outA * 255;
      }
    }
  }
}

function applyOverlay(canvas, overlay) {
  for (let i = 0; i < canvas.length; i += 4) {
    const alpha = overlay[i + 3];

    if (alpha === 0) continue;

    if (alpha === 255) {
      canvas[i] = overlay[i];
      canvas[i + 1] = overlay[i + 1];
      canvas[i + 2] = overlay[i + 2];
      canvas[i + 3] = 255;
    } else {
      const a = alpha / 255;

      canvas[i] = overlay[i] * a + canvas[i] * (1 - a);
      canvas[i + 1] = overlay[i + 1] * a + canvas[i + 1] * (1 - a);
      canvas[i + 2] = overlay[i + 2] * a + canvas[i + 2] * (1 - a);
      canvas[i + 3] = 255;
    }
  }
}

function clearPreviousFrame(canvas, frame) {
  const { left, top, width, height } = frame.dims;

  for (let y = 0; y < height; y++) {
    const start = ((top + y) * WIDTH + left) * 4;
    const end = start + width * 4;
    canvas.fill(0, start, end);
  }
}

async function personalizeGIF(gifBuffer, data) {
  const parsed = parseGIF(gifBuffer);
  const frames = decompressFrames(parsed, true);

  if (!frames.length) {
    throw new Error("O GIF não possui quadros.");
  }

  const overlay = await createOverlay(
    data.cliente_nome,
    data.produto,
    data.dias,
    data.valor
  );

  let canvas = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  let previousFrame = null;
  let restoreCanvas = null;

  const encoder = GIFEncoder({ auto: true });

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];

    if (previousFrame) {
      if (previousFrame.disposalType === 2) {
        clearPreviousFrame(canvas, previousFrame);
      } else if (
        previousFrame.disposalType === 3 &&
        restoreCanvas
      ) {
        canvas = restoreCanvas;
      }
    }

    if (frame.disposalType === 3) {
      restoreCanvas = new Uint8ClampedArray(canvas);
    } else {
      restoreCanvas = null;
    }

    drawPatch(canvas, frame);

    const outputFrame = new Uint8ClampedArray(canvas);
    applyOverlay(outputFrame, overlay);

    const palette = quantize(outputFrame, 256);
    const indexed = applyPalette(outputFrame, palette);

    encoder.writeFrame(
      indexed,
      WIDTH,
      HEIGHT,
      {
        palette,
        delay: frame.delay || 70,
        repeat: i === 0 ? 0 : undefined,
        dispose: 1
      }
    );

    previousFrame = frame;
  }

  encoder.finish();

  return encoder.bytes();
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") {
      return Response.json({
        success: false,
        error: "Use POST."
      }, { status: 405 });
    }

    if (
      request.headers.get("Authorization") !== env.WORKER_KEY
    ) {
      return Response.json({
        success: false,
        error: "Acesso não autorizado."
      }, { status: 401 });
    }

    try {
      const data = await request.json();

      const { cliente, produto, dias, valor } = data;

      if (!cliente || !produto || !dias || !valor) {
        return Response.json({
          success: false,
          error: "Dados da compra incompletos."
        }, { status: 400 });
      }

      if (!/^\d{17,20}$/.test(String(cliente))) {
        return Response.json({
          success: false,
          error: "ID do Discord inválido."
        }, { status: 400 });
      }

      const clienteNome = await getDiscordName(
        String(cliente),
        env.DISCORD_TOKEN
      );

      const gifResponse = await env.ASSETS.fetch(
        new Request(new URL(GIF_FILE, request.url))
      );

      if (!gifResponse.ok) {
        throw new Error("Não encontrei o GIF na pasta assets.");
      }

      const originalGIF = await gifResponse.arrayBuffer();

      const personalizedGIF = await personalizeGIF(
        originalGIF,
        {
          cliente_nome: clienteNome,
          produto: String(produto),
          dias: String(dias),
          valor: String(valor)
        }
      );

      const form = new FormData();

      form.append(
        "payload_json",
        JSON.stringify({
          content: `<@${cliente}>`,
          allowed_mentions: {
            users: [String(cliente)]
          },
          attachments: [{
            id: 0,
            filename: "upzone-venda.gif"
          }]
        })
      );

      form.append(
        "files[0]",
        new Blob([personalizedGIF], {
          type: "image/gif"
        }),
        "upzone-venda.gif"
      );

      const discord = await fetch(
        `https://discord.com/api/v10/channels/${CHANNEL_ID}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bot ${env.DISCORD_TOKEN}`
          },
          body: form
        }
      );

      const result = await discord.json();

      if (!discord.ok) {
        throw new Error(
          result.message || "Erro ao enviar o GIF ao Discord."
        );
      }

      return Response.json({
        success: true,
        message: "Comprovante personalizado enviado!",
        cliente: clienteNome,
        message_id: result.id
      });

    } catch (error) {
      return Response.json({
        success: false,
        error: error.message
      }, { status: 500 });
    }
  }
};
