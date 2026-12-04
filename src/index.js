
const CHANNEL_ID = "1551431646086168647";
const GIF_FILE = "/upzone_venda_animada-1.gif";

export default {
  async fetch(request, env) {
    if (request.method !== "POST") {
      return Response.json({
        success: false,
        error: "Use POST."
      }, { status: 405 });
    }

    if (request.headers.get("Authorization") !== env.WORKER_KEY) {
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

      if (!env.DISCORD_TOKEN || !env.ASSETS) {
        throw new Error("Configure DISCORD_TOKEN e ASSETS.");
      }

      const gifResponse = await env.ASSETS.fetch(
        new Request(new URL(GIF_FILE, request.url))
      );

      if (!gifResponse.ok) {
        throw new Error("GIF não encontrado em assets.");
      }

      const gifBlob = await gifResponse.blob();

      const form = new FormData();

      form.append("payload_json", JSON.stringify({
        content: `<@${cliente}>`,
        allowed_mentions: {
          users: [String(cliente)]
        },
        attachments: [{
          id: 0,
          filename: "upzone-venda.gif"
        }]
      }));

      form.append("files[0]", gifBlob, "upzone-venda.gif");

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
        throw new Error(result.message || "Erro ao enviar para o Discord.");
      }

      return Response.json({
        success: true,
        message: "GIF enviado!",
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
