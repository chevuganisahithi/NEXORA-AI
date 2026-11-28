(() => {
  "use strict";

  const AI_NAME = "NEXORA";
  const AI_IMAGE = "https://res.cloudinary.com/dqqyvozdw/image/upload/v1795887197/uilqhtzu9yinz6s1s6au.avif";
  const STORAGE_KEY = "nexora_chats_v1";
  const MAX_CHATS = 50;
  const MAX_INPUT = 12000;
  const NOTE_TEXT = `${AI_NAME} can make mistakes.`;

  const $ = (id) => document.getElementById(id);
  const scrollBox = $("scroll");
  const welcome = $("welcome");
  const messagesBox = $("messages");
  const chatList = $("chatList");
  const form = $("form");
  const input = $("input");
  const sendBtn = $("send");
  const note = $("note");
  const menuBtn = $("menuBtn");

  let chats = loadChats();
  let currentId = null; // null means a new, empty chat
  const pending = new Set();
  const errors = new Map();

  /* ---------- Storage ---------- */
  function loadChats() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(data)
        ? data.filter((c) => c && c.id && Array.isArray(c.messages))
        : [];
    } catch {
      return [];
    }
  }

  function saveChats() {
    chats.sort((a, b) => b.updated - a.updated);
    chats = chats.slice(0, MAX_CHATS);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    } catch {
      showNote("Browser storage is unavailable or full. Chats may not be saved.");
    }
  }

  const getChat = (id) => chats.find((c) => c.id === id);

  /* ---------- Helpers ---------- */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function iconButton(className, icon, label) {
    const button = el("button", className);
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.appendChild(el("i", icon));
    return button;
  }

  // The letter stays underneath, so it shows if the image fails
  function fillAvatar(node) {
    node.textContent = AI_NAME.charAt(0);
    const img = new Image();
    img.alt = AI_NAME;
    img.onerror = () => {
      const png = AI_IMAGE.replace(/\.avif$/i, ".png");
      if (img.src !== png) img.src = png; // try a PNG version first
      else img.remove();
    };
    img.src = AI_IMAGE;
    node.appendChild(img);
    return node;
  }

  const formatTime = (ts) =>
    new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = el("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    }
  }

  let noteTimer;
  function showNote(text) {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.classList.add("warn");
    noteTimer = setTimeout(() => {
      note.textContent = NOTE_TEXT;
      note.classList.remove("warn");
    }, 4000);
  }

  /* ---------- Safe formatting ---------- */
  const escapeHtml = (s) =>
    s.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);

  function inline(text) {
    const codes = [];
    let s = text.replace(/\u0000/g, "").replace(/`([^`\n]+)`/g, (_, code) => {
      codes.push(code);
      return `\u0000${codes.length - 1}\u0000`;
    });
    s = escapeHtml(s)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)\u0000]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[i])}</code>`);
  }

  function codeBlock(lang, code) {
    return `<div class="code-block"><div class="code-head">` +
      `<span>${escapeHtml(lang || "code")}</span>` +
      `<button type="button" class="copy-code"><i class="fa-regular fa-copy"></i> <span>Copy code</span></button>` +
      `</div><pre><code>${escapeHtml(code)}</code></pre></div>`;
  }

  function renderMarkdown(source) {
    const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
    let html = "";
    let paragraph = [];
    let list = null;

    const flushParagraph = () => {
      if (paragraph.length) html += `<p>${paragraph.map(inline).join("<br>")}</p>`;
      paragraph = [];
    };
    const closeList = () => {
      if (list) html += `</${list}>`;
      list = null;
    };
    const flush = () => { flushParagraph(); closeList(); };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match;

      if ((match = line.match(/^(\s*)(`{3,})\s*([^\s`]*)[^`]*$/))) {
        flush();
        const [, indent, fence, lang] = match;
        const closing = new RegExp(`^\\s*\`{${fence.length},}\\s*$`);
        const code = [];
        while (++i < lines.length && !closing.test(lines[i])) {
          code.push(lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
        }
        html += codeBlock(lang, code.join("\n"));
      } else if ((match = line.match(/^\s*(#{1,6})\s+(.+)$/))) {
        flush();
        const level = Math.min(match[1].length + 1, 4);
        html += `<h${level}>${inline(match[2])}</h${level}>`;
      } else if ((match = line.match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(.+)$/))) {
        flushParagraph();
        const [, indent, bullet, number, text] = match;
        const type = bullet ? "ul" : "ol";
        const isSub = indent.length >= 2 && list !== null;
        if (!isSub && list !== type) {
          closeList();
          list = type;
          html += `<${type}>`;
        } else if (!list) {
          list = type;
          html += `<${type}>`;
        }
        const value = !isSub && number && list === "ol" ? ` value="${Number(number)}"` : "";
        html += `<li${isSub ? ' class="sub"' : ""}${value}>${inline(text)}</li>`;
      } else if (!line.trim()) {
        flush();
      } else {
        closeList();
        paragraph.push(line);
      }
    }
    flush();
    return html;
  }

  /* ---------- Rendering ---------- */
  function aiRow() {
    const row = el("div", "msg ai");
    const body = el("div", "ai-body");
    row.append(fillAvatar(el("span", "avatar")), body);
    return { row, body };
  }

  function createMessage(message) {
    if (message.role === "user") {
      const row = el("div", "msg user");
      row.appendChild(el("div", "bubble", message.content));
      return row;
    }

    const { row, body } = aiRow();
    const content = el("div", "content");
    content.innerHTML = renderMarkdown(message.content);

    const actions = el("div", "actions");
    const copy = iconButton("action", "fa-regular fa-copy", "Copy reply");
    const copied = el("span", "copied time");
    let copyTimer;
    copy.onclick = async () => {
      const ok = await copyText(message.content);
      copied.textContent = ok ? "Copied" : "Copy failed";
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied.textContent = ""), 1500);
    };

    const up = iconButton("action", "fa-regular fa-thumbs-up", "Good reply");
    const down = iconButton("action", "fa-regular fa-thumbs-down", "Bad reply");

    const paintVotes = () => {
      [[up, "up"], [down, "down"]].forEach(([button, value]) => {
        const active = message.vote === value;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
        const icon = button.querySelector("i");
        icon.classList.toggle("fa-solid", active);
        icon.classList.toggle("fa-regular", !active);
      });
    };
    const vote = (value) => {
      message.vote = message.vote === value ? null : value;
      paintVotes();
      saveChats();
    };
    up.onclick = () => vote("up");
    down.onclick = () => vote("down");
    paintVotes();

    actions.append(copy, el("span", "time", formatTime(message.time)), up, down, copied);
    body.append(content, actions);
    return row;
  }

  function typingRow() {
    const { row, body } = aiRow();
    const dots = el("div", "content typing");
    dots.setAttribute("aria-label", `${AI_NAME} is typing`);
    dots.append(el("span"), el("span"), el("span"));
    body.appendChild(dots);
    return row;
  }

  function errorRow(chatId) {
    const { row, body } = aiRow();
    const box = el("div", "error-box", `Oops! ${errors.get(chatId)}`);
    const retry = el("button", "retry", "Try again");
    retry.type = "button";
    retry.onclick = () => requestReply(chatId);
    box.appendChild(retry);
    body.appendChild(box);
    return row;
  }

  function renderMessages(scrollMode = "bottom") {
    const chat = getChat(currentId);
    welcome.hidden = Boolean(chat);
    messagesBox.hidden = !chat;
    messagesBox.replaceChildren();

    if (chat) {
      chat.messages.forEach((m) => messagesBox.appendChild(createMessage(m)));
      const last = chat.messages[chat.messages.length - 1];

      if (pending.has(chat.id)) {
        messagesBox.appendChild(typingRow());
      } else {
        // Also covers a page reload while a reply was loading
        if (last && last.role === "user" && !errors.has(chat.id)) {
          errors.set(chat.id, "This message has no reply yet.");
        }
        if (errors.has(chat.id)) messagesBox.appendChild(errorRow(chat.id));
      }
    }

    requestAnimationFrame(() => {
      const lastRow = messagesBox.lastElementChild;
      if (!chat) {
        scrollBox.scrollTop = 0;
      } else if (scrollMode === "reply" && lastRow) {
        // Show the start of a new reply
        scrollBox.scrollTop +=
          lastRow.getBoundingClientRect().top - scrollBox.getBoundingClientRect().top - 12;
      } else {
        scrollBox.scrollTop = scrollBox.scrollHeight;
      }
    });
  }

  function renderHistory() {
    chatList.replaceChildren();
    if (!chats.length) {
      chatList.appendChild(el("li", "empty-history", "No chats yet."));
      return;
    }
    chats.forEach((chat) => {
      const item = el("li", `chat-item${chat.id === currentId ? " active" : ""}`);

      const open = el("button", "chat-open", chat.title);
      open.type = "button";
      open.onclick = () => {
        currentId = chat.id;
        closeMenu();
        renderHistory();
        renderMessages();
        updateSendButton();
      };

      const remove = iconButton("chat-delete", "fa-solid fa-trash", "Delete chat");
      remove.onclick = () => {
        if (!confirm("Delete this chat?")) return;
        chats = chats.filter((c) => c.id !== chat.id);
        errors.delete(chat.id);
        pending.delete(chat.id);
        saveChats();
        if (currentId === chat.id) {
          currentId = null;
          renderMessages();
        }
        renderHistory();
        updateSendButton();
      };

      item.append(open, remove);
      chatList.appendChild(item);
    });
  }

  /* ---------- Chat logic ---------- */
  async function requestReply(chatId) {
    const chat = getChat(chatId);
    if (!chat || pending.has(chatId)) return;

    pending.add(chatId);
    errors.delete(chatId);
    if (currentId === chatId) renderMessages();
    updateSendButton();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 65000);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: chat.messages.slice(-20).map(({ role, content }) => ({ role, content }))
        }),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || `The server returned an error (${response.status}).`);
      }
      if (!data.reply) throw new Error("I got an empty reply. Please try again.");
      if (!getChat(chatId)) return; // chat was deleted while waiting

      chat.messages.push({ role: "assistant", content: data.reply, time: Date.now(), vote: null });
      chat.updated = Date.now();
      saveChats();
    } catch (error) {
      let message = error.message;
      if (error.name === "AbortError") message = "That took too long. Please try again.";
      else if (error instanceof TypeError) message = "I couldn't connect. Check your internet and try again.";
      if (getChat(chatId)) errors.set(chatId, message);
    } finally {
      clearTimeout(timeout);
      pending.delete(chatId);
      renderHistory();
      if (currentId === chatId) renderMessages(errors.has(chatId) ? "bottom" : "reply");
      updateSendButton();
    }
  }

  function sendMessage(text) {
    const content = text.trim();
    if (!content || pending.has(currentId)) return false;
    if (content.length > MAX_INPUT) {
      showNote(`Message is too long (${content.length}/${MAX_INPUT}). Send a smaller part.`);
      return false;
    }

    let chat = getChat(currentId);
    if (!chat) {
      chat = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: content.replace(/\s+/g, " ").slice(0, 45),
        messages: [],
        updated: Date.now()
      };
      chats.unshift(chat);
      currentId = chat.id;
    }

    chat.messages.push({ role: "user", content, time: Date.now() });
    chat.updated = Date.now();
    errors.delete(chat.id);
    saveChats();
    renderHistory();
    requestReply(chat.id);
    return true;
  }

  /* ---------- Input and menu ---------- */
  function resizeInput() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
    input.style.overflowY = input.scrollHeight > 180 ? "auto" : "hidden";
  }

  function updateSendButton() {
    sendBtn.disabled = !input.value.trim() || pending.has(currentId);
  }

  function setMenu(open) {
    document.body.classList.toggle("menu-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  }
  const closeMenu = () => setMenu(false);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (sendMessage(input.value)) {
      input.value = "";
      resizeInput();
      updateSendButton();
    }
  });

  input.addEventListener("input", () => {
    resizeInput();
    updateSendButton();
  });

  input.addEventListener("keydown", (event) => {
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !isTouch) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  messagesBox.addEventListener("click", async (event) => {
    const button = event.target.closest(".copy-code");
    if (!button) return;
    const code = button.closest(".code-block").querySelector("pre code").textContent;
    const label = button.querySelector("span");
    label.textContent = (await copyText(code)) ? "Copied" : "Copy failed";
    setTimeout(() => (label.textContent = "Copy code"), 1500);
  });

  document.querySelectorAll(".suggestion").forEach((card) => {
    card.addEventListener("click", () => sendMessage(card.dataset.prompt));
  });

  $("newChat").addEventListener("click", () => {
    currentId = null;
    input.value = "";
    resizeInput();
    updateSendButton();
    closeMenu();
    renderHistory();
    renderMessages();
  });

  menuBtn.addEventListener("click", () => setMenu(true));
  $("overlay").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeMenu());

  /* ---------- Start ---------- */
  document.querySelectorAll("[data-avatar]").forEach(fillAvatar);
  renderHistory();
  renderMessages();
})();
