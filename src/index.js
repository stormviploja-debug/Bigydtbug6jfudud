
const CHANNEL_ID = "1551431646086168647";

export default {
  async fetch(request, env) {
    const cors = {
      "Content-Type": "application/json",
    };

    if (request.method !== "POST") {
      return Response.json(
        { error: "Use POST." },
        { status: 405, headers: cors }
      );
    }

    const key = request.headers.get("Authorization");

    if (key !== env.WORKER_KEY) {
      return Response.json(
        { error: "Acesso não autorizado." },
        { status: 401, headers: cors }
      );
    }

    try {
      const data = await request.json();

      const {
        cliente,
        produto,
        dias,
        valor
      } = data;

      if (!cliente || !produto || !dias || !valor) {
        return Response.json(
          { error: "Dados da compra incompletos." },
          { status: 400, headers: cors }
        );
      }

      const gif = await env.ASSETS.fetch(
        new Request(new URL("/modelo.gif", request.url))
      );

      if (!gif.ok) {
        throw new Error("Não foi possível carregar assets/modelo.gif");
      }

      const gifBlob = await gif.blob();

      const form = new FormData();

      form.append(
        "payload_json",
        JSON.stringify({
          content: `<@${cliente}>`,
          allowed_mentions: {
            users: [cliente]
          },
          attachments: [
            {
              id: 0,
              filename: "upzone-venda.gif"
            }
          ]
        })
      );

      form.append(
        "files[0]",
        gifBlob,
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
          result.message || "Erro ao enviar mensagem ao Discord."
        );
      }

      return Response.json({
        success: true,
        message: "Comprovante enviado!",
        message_id: result.id
      }, { headers: cors });

    } catch (error) {
      return Response.json({
        success: false,
        error: error.message
      }, { status: 500, headers: cors });
    }
  }
};

