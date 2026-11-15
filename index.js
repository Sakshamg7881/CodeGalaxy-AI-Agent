import { GoogleGenAI } from "@google/genai";

const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
    console.error("GEMINI_API_KEY missing in .env");
    process.exit(1);
}

const ai = new GoogleGenAI({
    apiKey: API_KEY
});

const server = Bun.serve({
    port: Number(process.env.PORT) || 3002,
    idleTimeout: 255,

    async fetch(req, server) {
        const url = new URL(req.url);

        // Serve frontend files
        const files = {
            "/": ["./index.html", "text/html"],
            "/style.css": ["./style.css", "text/css"],
            "/script.js": ["./script.js", "text/javascript"]
        };

        if (req.method === "GET" && files[url.pathname]) {
            const [path, type] = files[url.pathname];

            return new Response(Bun.file(path), {
                headers: {
                    "Content-Type": `${type}; charset=utf-8`
                }
            });
        }

        // Gemini Chat API
        if (req.method === "POST" && url.pathname === "/chat") {
            try {
                server.timeout(req, 0);

                const { message, history = [] } = await req.json();

                if (!message || typeof message !== "string") {
                    return new Response("Invalid message", {
                        status: 400
                    });
                }

                const instructions = `
You are CodeGalaxy AI, an intelligent coding and general-purpose AI assistant.

RESPONSE FORMATTING RULES:

1. Always provide readable, well-structured Markdown.
2. Use headings (## and ###) for different sections.
3. Use bullet points and numbered lists wherever appropriate.
4. Explain concepts in simple, understandable language.
5. Put all programming code inside fenced code blocks with language names.
6. Never put long code inside normal paragraphs.
7. Explain bugs, their causes, and their solutions separately.
8. Use tables when comparing multiple things.
9. Keep simple answers short, but explain technical questions properly.
10. Never return an entire explanation as one unformatted line.
11. Do not unnecessarily repeat the question.
12. Do not claim code was executed unless you actually executed it.

IMPORTANT:
Use Markdown formatting in every response where it improves readability.
`;

                const conversation = history
                    .slice(-12)
                    .map(item => {
                        const role = item.role === "assistant"
                            ? "Assistant"
                            : "User";

                        return `${role}: ${item.content}`;
                    })
                    .join("\n\n");

                const prompt = `
${instructions}

PREVIOUS CONVERSATION:
${conversation || "No previous conversation."}

CURRENT USER MESSAGE:
${message}

Now respond to the current user message using proper Markdown formatting.
`;

                console.log("User:", message);

                const stream = await ai.interactions.create({
                    model: "gemini-3.5-flash",
                    input: prompt,
                    stream: true
                });

                const responseStream = async function* () {
                    try {
                        for await (const event of stream) {
                            if (
                                event.event_type === "step.delta" &&
                                event.delta?.type === "text" &&
                                event.delta.text
                            ) {
                                yield event.delta.text;
                            }
                        }
                    } catch (error) {
                        console.error("Gemini Stream Error:", error);
                        yield "\n\n**Error:** Response generation failed.";
                    }
                };

                return new Response(responseStream(), {
                    headers: {
                        "Content-Type": "text/plain; charset=utf-8",
                        "Cache-Control": "no-cache, no-transform",
                        "X-Content-Type-Options": "nosniff"
                    }
                });

            } catch (error) {
                console.error("Server Error:", error);

                return new Response(
                    "Unable to connect to Gemini. Please try again.",
                    { status: 500 }
                );
            }
        }

        return new Response("404 - Not Found", {
            status: 404
        });
    }
});

console.log(`CodeGalaxy AI running at http://localhost:${server.port}`);