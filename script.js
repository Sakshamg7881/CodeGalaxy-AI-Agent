const chatBox = document.getElementById("chatBox");
const userInput = document.getElementById("userInput");
const sendBtn = document.getElementById("sendBtn");
const newChatBtn = document.getElementById("newChatBtn");
const chatHistory = document.getElementById("chatHistory");
const welcome = document.getElementById("welcome");

let chats = JSON.parse(localStorage.getItem("codeGalaxyChats") || "[]");

let activeChatId = null;
let isGenerating = false;


// MARKDOWN CONFIGURATION

marked.setOptions({
    gfm: true,
    breaks: true
});


// SAVE ALL CHATS

function saveChats() {
    localStorage.setItem("codeGalaxyChats", JSON.stringify(chats));
}


// GET ACTIVE CHAT

function getActiveChat() {
    return chats.find(chat => chat.id === activeChatId);
}


// CREATE NEW CHAT

function createNewChat() {

    const chat = {
        id: Date.now().toString(),
        title: "New Chat",
        messages: [],
        createdAt: new Date().toISOString()
    };

    chats.unshift(chat);

    activeChatId = chat.id;

    saveChats();

    renderHistory();

    renderChat();

    userInput.focus();
}


// RENDER CHAT HISTORY

function renderHistory() {

    chatHistory.innerHTML = "";

    chats.forEach(chat => {

        const item = document.createElement("div");

        item.className = "history-item";

        if (chat.id === activeChatId) {
            item.classList.add("active");
        }

        const title = document.createElement("span");

        title.className = "history-title";
        title.textContent = chat.title;

        title.addEventListener("click", () => {
            if (isGenerating) return;

            activeChatId = chat.id;

            renderHistory();
            renderChat();
        });

        const deleteButton = document.createElement("button");

        deleteButton.className = "delete-chat";
        deleteButton.textContent = "×";
        deleteButton.title = "Delete chat";

        deleteButton.addEventListener("click", (event) => {

            event.stopPropagation();

            if (isGenerating && activeChatId === chat.id) return;

            chats = chats.filter(c => c.id !== chat.id);

            if (activeChatId === chat.id) {
                activeChatId = null;
                renderChat();
            }

            saveChats();
            renderHistory();

        });

        item.appendChild(title);
        item.appendChild(deleteButton);

        item.addEventListener("click", () => {

            if (isGenerating) return;

            activeChatId = chat.id;

            renderHistory();
            renderChat();

        });

        chatHistory.appendChild(item);

    });

}


// CREATE MESSAGE ELEMENT

function createMessageElement(role, content) {

    const message = document.createElement("div");

    message.className = `message ${role}-message`;

    const messageContent = document.createElement("div");

    messageContent.className = "message-content";

    message.appendChild(messageContent);

    chatBox.appendChild(message);

    if (role === "user") {
        messageContent.textContent = content;
    }

    return messageContent;

}


// FORMAT MARKDOWN

function formatResponse(text, element) {

    const html = marked.parse(text);

    element.innerHTML = DOMPurify.sanitize(html);

    // Syntax highlighting
    element.querySelectorAll("pre code").forEach(block => {
        hljs.highlightElement(block);
    });

    // Add copy buttons
    addCopyButtons(element);
}


// COPY CODE BUTTON

function addCopyButtons(element) {

    const blocks = element.querySelectorAll("pre");

    blocks.forEach(pre => {

        if (pre.parentElement.classList.contains("code-container")) {
            return;
        }

        const code = pre.querySelector("code");

        const container = document.createElement("div");

        container.className = "code-container";

        const header = document.createElement("div");

        header.className = "code-header";

        const language = document.createElement("span");

        language.textContent =
            code?.className.replace("hljs", "").replace("language-", "").trim()
            || "Code";

        const copyButton = document.createElement("button");

        copyButton.className = "copy-btn";
        copyButton.textContent = "Copy code";

        copyButton.addEventListener("click", async () => {

            try {

                await navigator.clipboard.writeText(
                    code ? code.textContent : pre.textContent
                );

                copyButton.textContent = "Copied!";

                setTimeout(() => {
                    copyButton.textContent = "Copy code";
                }, 1500);

            } catch (error) {

                copyButton.textContent = "Copy failed";

            }

        });

        header.appendChild(language);
        header.appendChild(copyButton);

        pre.parentNode.insertBefore(container, pre);

        container.appendChild(header);
        container.appendChild(pre);

    });

}


// RENDER SAVED CHAT

function renderChat() {

    chatBox.innerHTML = "";

    const chat = getActiveChat();

    if (!chat || chat.messages.length === 0) {

        chatBox.appendChild(welcome);

        welcome.style.display = "block";

        return;

    }

    chat.messages.forEach(message => {

        const element = createMessageElement(
            message.role,
            message.content
        );

        if (message.role === "assistant") {
            formatResponse(message.content, element);
        }

    });

    chatBox.scrollTop = chatBox.scrollHeight;

}


// SEND MESSAGE

async function sendMessage() {

    const message = userInput.value.trim();

    if (!message || isGenerating) return;

    if (!activeChatId) {
        createNewChat();
    }

    const chat = getActiveChat();

    if (!chat) return;

    isGenerating = true;

    sendBtn.disabled = true;

    welcome.style.display = "none";

    // Save user message
    chat.messages.push({
        role: "user",
        content: message
    });

    if (chat.title === "New Chat") {
        chat.title = message.slice(0, 35);
    }

    saveChats();
    renderHistory();

    createMessageElement("user", message);

    userInput.value = "";
    userInput.style.height = "auto";

    const botElement = createMessageElement("bot", "");

    botElement.textContent = "Thinking...";

    chatBox.scrollTop = chatBox.scrollHeight;

    let fullResponse = "";

    try {

        // Send previous messages as context
        const history = chat.messages.slice(0, -1);

        const response = await fetch("/chat", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                message,
                history
            })

        });

        if (!response.ok) {
            throw new Error(await response.text());
        }

        if (!response.body) {
            throw new Error("Streaming response unavailable.");
        }

        const reader = response.body.getReader();

        const decoder = new TextDecoder();

        while (true) {

            const { value, done } = await reader.read();

            if (done) break;

            fullResponse += decoder.decode(value, {
                stream: true
            });

            // Show streaming text while generating
            botElement.textContent = fullResponse;

            chatBox.scrollTop = chatBox.scrollHeight;

        }

        fullResponse += decoder.decode();

        // Render formatted response after completion
        formatResponse(fullResponse, botElement);

        // Save AI response
        chat.messages.push({
            role: "assistant",
            content: fullResponse
        });

        saveChats();

    } catch (error) {

        console.error(error);

        botElement.textContent = "Error: " + error.message;

    } finally {

        isGenerating = false;

        sendBtn.disabled = false;

        renderHistory();

        userInput.focus();

        chatBox.scrollTop = chatBox.scrollHeight;

    }

}


// NEW CHAT BUTTON

newChatBtn.addEventListener("click", () => {

    if (isGenerating) return;

    createNewChat();

});


// SEND BUTTON

sendBtn.addEventListener("click", sendMessage);


// ENTER TO SEND

userInput.addEventListener("keydown", event => {

    if (event.key === "Enter" && !event.shiftKey) {

        event.preventDefault();

        sendMessage();

    }

});


// AUTO RESIZE INPUT

userInput.addEventListener("input", () => {

    userInput.style.height = "auto";

    userInput.style.height =
        Math.min(userInput.scrollHeight, 150) + "px";

});


// SUGGESTION BUTTONS

document.querySelectorAll(".suggestions button").forEach(button => {

    button.addEventListener("click", () => {

        userInput.value = button.dataset.prompt;

        sendMessage();

    });

});


// INITIALIZE APPLICATION

function initializeApp() {

    if (chats.length > 0) {

        activeChatId = chats[0].id;

    } else {

        createNewChat();

    }

    renderHistory();
    renderChat();

}

initializeApp();