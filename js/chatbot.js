
(() => {
    function loadChatbotLibrary(id, src, globalName) {
        if (window[globalName]) return Promise.resolve();

        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.id = id;
            script.src = src;
            script.async = true;
            script.onload = () => window[globalName] ? resolve() : reject(new Error("Library did not initialize"));
            script.onerror = () => reject(new Error("Library could not be loaded"));
            document.head.appendChild(script);
        });
    }

    const markdownLibrariesReady = Promise.all([
        loadChatbotLibrary(
            "careerconnect-marked",
            "https://cdn.jsdelivr.net/npm/marked@18.4.2/lib/marked.umd.js",
            "marked"
        ),
        loadChatbotLibrary(
            "careerconnect-dompurify",
            "https://cdn.jsdelivr.net/npm/dompurify@3.5.1/dist/purify.min.js",
            "DOMPurify"
        )
    ]).catch(() => null);

    function initializeChatbot() {
        // Prevent the chatbot from being added twice.
        if (document.getElementById("careerconnect-chatbot")) return;

        // This is a static, developer-authored shell; AI content is rendered separately.
        const root = document.createElement("div");
        root.id = "careerconnect-chatbot";

        root.innerHTML = `
            <button
                class="chatbot-launcher"
                id="chatbot-launcher"
                type="button"
                aria-label="Open CareerConnect Assistant"
                aria-controls="chatbot-window"
                aria-expanded="false"></button>

            <section
                class="chatbot-window"
                id="chatbot-window"
                role="dialog"
                aria-label="CareerConnect Assistant"
                aria-hidden="true">

                <header class="chatbot-header">
                    <div class="chatbot-brand">
                        <div>
                            <div class="chatbot-title">CareerConnect Assistant</div>
                            <div class="chatbot-status"><span class="chatbot-online-dot" aria-hidden="true"></span>Online · Career Guide</div>
                        </div>
                    </div>

                    <div class="chatbot-header-actions">
                        <button class="chatbot-header-action" id="chatbot-history-toggle" type="button" aria-label="Show chat history" title="History" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg></button>
                        <button class="chatbot-header-action" id="chatbot-new-chat" type="button" aria-label="Start a new chat" title="New chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14"/></svg></button>
                        <button class="chatbot-close" id="chatbot-close" type="button" aria-label="Close chatbot" title="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
                    </div>
                </header>

                <nav class="chatbot-history" id="chatbot-history" aria-label="Saved conversations" hidden></nav>

                <section class="chatbot-welcome" id="chatbot-welcome" aria-label="Chat starter prompts">
                    <div class="chatbot-welcome-copy"><span>Career guidance, made personal</span><h2>Hello<span id="chatbot-first-name"> there</span>!</h2><p>What would you like to work on today?</p></div>
                    <div class="chatbot-welcome-grid">
                        <button type="button" data-question="Find jobs"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2"/></svg><span>Find jobs</span></button>
                        <button type="button" data-question="Find internships"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="M8 7h8M8 11h6"/></svg><span>Find internships</span></button>
                        <button type="button" data-question="Help me improve my resume and identify skills gaps for my target role."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg><span>Resume tips</span></button>
                        <button type="button" data-mode="interview_prep" data-question="Start interview prep for my target role."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0-9 9v5a2 2 0 0 0 2 2h2v-7H5a7 7 0 0 1 14 0h-2v7h2a2 2 0 0 0 2-2v-5a9 9 0 0 0-9-9Z"/><path d="M9 20h4"/></svg><span>Interview prep</span></button>
                    </div>
                    <button class="chatbot-account-help" type="button" data-question="I need help with my CareerConnect account.">Account help</button>
                </section>

                <div
                    class="chatbot-messages"
                    id="chatbot-messages"
                    aria-live="polite"
                    aria-relevant="additions text">
                </div>

                <button class="chatbot-scroll-latest" id="chatbot-scroll-latest" type="button" hidden>Scroll to latest</button>

                <form class="chatbot-input-area" id="chatbot-form">
                    <div class="chatbot-input-wrap">
                        <textarea
                            id="chatbot-input"
                            placeholder="Ask me something..."
                            maxlength="500"
                            rows="1"
                            aria-label="Type your message"></textarea>
                    </div>
                    <span class="chatbot-char-count" id="chatbot-char-count" aria-live="off" hidden>0/500</span>
                    <button class="chatbot-send" id="chatbot-send" type="submit" aria-label="Send message" title="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>
                </form>
            </section>
        `;

        document.body.appendChild(root);

        const launcher = root.querySelector("#chatbot-launcher");
        const chatWindow = root.querySelector("#chatbot-window");
        const closeButton = root.querySelector("#chatbot-close");
        const newChatButton = root.querySelector("#chatbot-new-chat");
        const historyToggle = root.querySelector("#chatbot-history-toggle");
        const historyPanel = root.querySelector("#chatbot-history");
        const messages = root.querySelector("#chatbot-messages");
        const form = root.querySelector("#chatbot-form");
        const input = root.querySelector("#chatbot-input");
        const quickActions = root.querySelector("#chatbot-welcome");
        const firstName = root.querySelector("#chatbot-first-name");
        const scrollLatest = root.querySelector("#chatbot-scroll-latest");
        const charCount = root.querySelector("#chatbot-char-count");
        const sendButton = root.querySelector("#chatbot-send");
        const conversation = [];
        const storageKey = "careerconnect-chat-history";
        let isSending = false;
        let isRestoring = true;
        let activeController = null;
        let currentConversationId = null;
        let signedInHistory = false;
        let chatMode = "normal";
        let deadlineNoticeLoaded = false;
        let shouldFollowMessages = true;

        function createEyeIcon(className) {
            const namespace = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(namespace, "svg");
            svg.setAttribute("viewBox", "0 0 100 60");
            svg.setAttribute("class", className);
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("focusable", "false");

            const eyes = [];
            [30, 70].forEach((centerX) => {
                const track = document.createElementNS(namespace, "g");
                track.setAttribute("class", "chatbot-eye-track");

                const unit = document.createElementNS(namespace, "g");
                unit.setAttribute("class", "chatbot-eye-unit");

                const oval = document.createElementNS(namespace, "ellipse");
                oval.setAttribute("class", "chatbot-eye-oval");
                oval.setAttribute("cx", String(centerX));
                oval.setAttribute("cy", "30");
                oval.setAttribute("rx", "16");
                oval.setAttribute("ry", "20");
                oval.setAttribute("fill", "#fff");

                unit.appendChild(oval);
                track.appendChild(unit);
                svg.appendChild(track);
                eyes.push({ element: track, centerX: centerX, x: 0, y: 0, targetX: 0, targetY: 0 });
            });
            return { svg: svg, eyes: eyes };
        }

        const launcherEyes = createEyeIcon("chatbot-eye-icon chatbot-launcher-eyes");
        launcher.appendChild(launcherEyes.svg);

        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const touchDevice = window.matchMedia("(hover: none), (pointer: coarse)").matches;
        let animationFrame = 0;
        let blinkTimer = 0;
        let idleTimer = 0;
        let blinkEndTimer = 0;
        let lastPointerMove = performance.now();
        let pointerX = window.innerWidth / 2;
        let pointerY = window.innerHeight / 2;
        let eyesThinking = false;
        let animationRunning = false;
        let destroyed = false;

        function randomBetween(minimum, maximum) {
            return minimum + Math.random() * (maximum - minimum);
        }

        function setEyesHappy(happy) {
            launcherEyes.svg.classList.toggle("is-happy", happy);
        }

        function setEyesThinking(thinking) {
            eyesThinking = thinking;
            if (!thinking) {
                launcherEyes.eyes.forEach((eye) => {
                    eye.targetX = 0;
                    eye.targetY = 0;
                });
            }
            launcherEyes.svg.classList.toggle("is-thinking", thinking);
        }

        function drawEyes() {
            launcherEyes.eyes.forEach((eye) => {
                eye.x += (eye.targetX - eye.x) * .18;
                eye.y += (eye.targetY - eye.y) * .18;
                eye.element.setAttribute(
                    "transform",
                    `translate(${eye.x.toFixed(2)}, ${eye.y.toFixed(2)})`
                );
            });
        }

        function animateEyes() {
            animationRunning = false;
            if (destroyed || document.hidden || reduceMotion.matches) return;
            animationRunning = true;
            const now = performance.now();

            if (eyesThinking) {
                launcherEyes.eyes.forEach((eye, index) => {
                    eye.targetX = Math.sin(now / 360 + index * .5) * 3.5;
                    eye.targetY = -4;
                });
            } else if (!touchDevice && now - lastPointerMove < 2000) {
                const rect = launcher.getBoundingClientRect();
                launcherEyes.eyes.forEach((eye) => {
                    const eyeX = rect.left + rect.width * eye.centerX / 100;
                    const eyeY = rect.top + rect.height / 2;
                    const dx = pointerX - eyeX;
                    const dy = pointerY - eyeY;
                    const distance = Math.hypot(dx, dy) || 1;
                    eye.targetX = Math.max(-4, Math.min(4, (dx / distance) * 4));
                    eye.targetY = Math.max(-4, Math.min(4, (dy / distance) * 4));
                });
            }

            drawEyes();
            animationFrame = window.requestAnimationFrame(animateEyes);
        }

        function startEyeAnimation() {
            if (!animationRunning && !destroyed && !document.hidden && !reduceMotion.matches) {
                animationRunning = true;
                animationFrame = window.requestAnimationFrame(animateEyes);
            }
        }

        function scheduleBlink() {
            window.clearTimeout(blinkTimer);
            if (destroyed || document.hidden || reduceMotion.matches) return;
            blinkTimer = window.setTimeout(() => {
                launcherEyes.svg.classList.add("is-blinking");
                blinkEndTimer = window.setTimeout(() => {
                    launcherEyes.svg.classList.remove("is-blinking");
                    scheduleBlink();
                }, 120);
            }, randomBetween(3000, 6000));
        }

        function scheduleIdleGlance() {
            window.clearTimeout(idleTimer);
            if (destroyed || document.hidden || reduceMotion.matches) return;
            idleTimer = window.setTimeout(() => {
                if (touchDevice || performance.now() - lastPointerMove >= 2000) {
                    launcherEyes.eyes.forEach((eye) => {
                        eye.targetX = randomBetween(-4, 4);
                        eye.targetY = randomBetween(-4, 4);
                    });
                }
                scheduleIdleGlance();
            }, randomBetween(2000, 4000));
        }

        function handlePointerMove(event) {
            if (reduceMotion.matches) return;
            pointerX = event.clientX;
            pointerY = event.clientY;
            lastPointerMove = performance.now();
        }

        function handleVisibilityChange() {
            if (document.hidden) {
                window.cancelAnimationFrame(animationFrame);
                window.clearTimeout(blinkTimer);
                window.clearTimeout(idleTimer);
                window.clearTimeout(blinkEndTimer);
                animationRunning = false;
                launcherEyes.svg.classList.remove("is-blinking");
                return;
            }
            startEyeAnimation();
            scheduleBlink();
            scheduleIdleGlance();
        }

        function handleMotionPreferenceChange() {
            if (reduceMotion.matches) {
                window.cancelAnimationFrame(animationFrame);
                window.clearTimeout(blinkTimer);
                window.clearTimeout(idleTimer);
                window.clearTimeout(blinkEndTimer);
                animationRunning = false;
                launcherEyes.eyes.forEach((eye) => {
                    eye.x = 0;
                    eye.y = 0;
                    eye.targetX = 0;
                    eye.targetY = 0;
                });
                drawEyes();
                launcherEyes.svg.classList.remove("is-blinking");
            } else {
                startEyeAnimation();
                scheduleBlink();
                scheduleIdleGlance();
            }
        }

        function cleanupEyeAnimation() {
            destroyed = true;
            window.cancelAnimationFrame(animationFrame);
            window.clearTimeout(blinkTimer);
            window.clearTimeout(idleTimer);
            window.clearTimeout(blinkEndTimer);
            document.removeEventListener("pointermove", handlePointerMove);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("pagehide", cleanupEyeAnimation);
            if (typeof reduceMotion.removeEventListener === "function") {
                reduceMotion.removeEventListener("change", handleMotionPreferenceChange);
            }
        }

        document.addEventListener("pointermove", handlePointerMove, { passive: true });
        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("pagehide", cleanupEyeAnimation, { once: true });
        if (typeof reduceMotion.addEventListener === "function") {
            reduceMotion.addEventListener("change", handleMotionPreferenceChange);
        }
        startEyeAnimation();
        scheduleBlink();
        scheduleIdleGlance();

        function persistConversation() {
            try {
                window.sessionStorage.setItem(storageKey, JSON.stringify({ messages: conversation, mode: chatMode }));
            } catch (error) {
                // Storage may be disabled or full; chat still works for this page.
            }
        }

        function addWelcomeMessage() {
            messages.replaceChildren();
            quickActions.hidden = false;
        }

        async function requestApi(path, options = {}) {
            const apiUrl = window.CareerConnect && typeof window.CareerConnect.apiUrl === "function"
                ? window.CareerConnect.apiUrl(path) : path;
            return fetch(apiUrl, {
                credentials: "include",
                ...options,
                headers: { "Content-Type": "application/json", ...(options.headers || {}) }
            });
        }

        async function requestChatJson(requestBody, signal) {
            const response = await requestApi("/api/chat", {
                method: "POST", body: requestBody, signal: signal
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || typeof result.reply !== "string") {
                throw new Error(result.error || "The assistant could not answer right now.");
            }
            return result;
        }

        function loadWelcomeGreeting() {
            requestApi("/api/auth/me").then((response) => response.ok ? response.json() : null)
                .then((result) => {
                    const name = result && result.user && typeof result.user.name === "string"
                        ? result.user.name.trim().split(/\s+/)[0] : "";
                    if (name) firstName.textContent = " " + name;
                }).catch(() => {});
            requestApi("/api/chat/suggestions").then((response) => response.ok ? response.json() : null)
                .then((result) => {
                    if (!result || !Array.isArray(result.suggestions)) return;
                    quickActions.querySelectorAll(".chatbot-welcome-grid button").forEach((button, index) => {
                        const suggestion = result.suggestions[index];
                        if (!suggestion) return;
                        button.dataset.question = suggestion;
                        const label = button.querySelector("span");
                        if (label) label.textContent = suggestion;
                    });
                }).catch(() => {});
        }

        function drawConversationHistory(items) {
            historyPanel.replaceChildren();
            items.forEach((item) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "chatbot-history-item";
                button.textContent = item.title || "New chat";
                button.addEventListener("click", () => restoreServerConversation(item));
                historyPanel.appendChild(button);
            });
            if (!items.length) {
                const empty = document.createElement("p");
                empty.textContent = "Your saved conversations will appear here.";
                historyPanel.appendChild(empty);
            }
        }

        async function loadServerHistory(refreshOnly = false) {
            try {
                const response = await requestApi("/api/chat/conversations");
                if (!response.ok) return false;
                const result = await response.json();
                if (!Array.isArray(result.conversations)) return false;
                signedInHistory = true;
                drawConversationHistory(result.conversations);
                if (refreshOnly) return true;
                if (result.conversations.length) {
                    await restoreServerConversation(result.conversations[0]);
                } else {
                    messages.replaceChildren();
                    addWelcomeMessage();
                    quickActions.hidden = false;
                }
                return true;
            } catch (error) {
                return false;
            }
        }

        async function restoreServerConversation(item) {
            currentConversationId = item.id;
            chatMode = item.mode === "interview_prep" ? "interview_prep" : "normal";
            conversation.length = 0;
            messages.replaceChildren();
            const saved = Array.isArray(item.messages) ? item.messages.slice(-50) : [];
            conversation.push(...saved.filter((message) =>
                message && ["user", "assistant"].includes(message.role) &&
                typeof message.content === "string" && message.content.length <= 2000
            ));
            if (!conversation.length) addWelcomeMessage();
            for (const message of conversation) {
                const bubble = addMessage(message.content, message.role);
                if (message.role === "assistant") {
                    await renderAssistantMessage(bubble, message.content);
                    addFeedbackControls(bubble, message.content);
                    addFollowupChips(bubble, message.content);
                }
            }
            quickActions.hidden = conversation.length > 0;
            historyPanel.hidden = true;
            historyToggle.setAttribute("aria-expanded", "false");
        }

        async function restoreConversation() {
            input.disabled = true;
            sendButton.disabled = true;
            try {
                if (await loadServerHistory()) return;
                let saved;
                try {
                    saved = JSON.parse(window.sessionStorage.getItem(storageKey) || "[]");
                } catch (error) {
                    saved = [];
                }
                if (Array.isArray(saved)) saved = { messages: saved, mode: "normal" };
                if (!saved || typeof saved !== "object" || !Array.isArray(saved.messages)) saved = { messages: [], mode: "normal" };
                chatMode = saved.mode === "interview_prep" ? "interview_prep" : "normal";
                const validMessages = saved.messages.slice(-18).filter((message) =>
                    message && ["user", "assistant"].includes(message.role) &&
                    typeof message.content === "string" && message.content.length <= 2000
                );
                if (!validMessages.length) {
                    addWelcomeMessage();
                    quickActions.hidden = false;
                    return;
                }

                conversation.push(...validMessages);
                quickActions.hidden = true;
                for (const message of validMessages) {
                    const bubble = addMessage(message.content, message.role);
                    if (message.role === "assistant") {
                        await renderAssistantMessage(bubble, message.content);
                    }
                }
            } finally {
                isRestoring = false;
                input.disabled = false;
                sendButton.disabled = false;
            }
        }

        function clearConversation() {
            if (isSending || isRestoring) return;
            conversation.length = 0;
            currentConversationId = null;
            chatMode = "normal";
            try {
                window.sessionStorage.removeItem(storageKey);
            } catch (error) {
                // Ignore unavailable browser storage.
            }
            messages.replaceChildren();
            addWelcomeMessage();
            quickActions.hidden = false;
            historyPanel.hidden = true;
            historyToggle.setAttribute("aria-expanded", "false");
        }

        function openChat() {
            chatWindow.classList.add("active");
            chatWindow.setAttribute("aria-hidden", "false");
            launcher.setAttribute("aria-expanded", "true");
            launcher.classList.add("is-chat-open");
            setEyesHappy(true);
            input.focus();
            if (!deadlineNoticeLoaded) {
                deadlineNoticeLoaded = true;
                requestApi("/api/me/upcoming-deadlines").then((response) => {
                    if (!response.ok) return null;
                    return response.json();
                }).then((result) => {
                    if (!result || !Array.isArray(result.deadlines) || !result.deadlines.length) return;
                    const internships = result.deadlines.filter((item) => item.category === "internship").length;
                    const jobs = result.deadlines.length - internships;
                    const summary = [jobs ? `${jobs} saved ${jobs === 1 ? "job" : "jobs"}` : "",
                        internships ? `${internships} saved ${internships === 1 ? "internship" : "internships"}` : ""]
                        .filter(Boolean).join(" and ");
                    addMessage(`${summary} close within the next 7 days.`, "bot");
                }).catch(() => {});
            }
        }

        function closeChat() {
            chatWindow.classList.remove("active");
            chatWindow.setAttribute("aria-hidden", "true");
            launcher.setAttribute("aria-expanded", "false");
            launcher.classList.remove("is-chat-open");
            setEyesHappy(false);
            launcher.focus();
        }

        function addMessage(message, sender, link = null) {
            const messageElement = document.createElement("div");
            messageElement.className =
                `chat-message ${sender === "user" ? "user-message" : "bot-message"}`;

            // Use textContent so user messages cannot inject HTML.
            const messageText = document.createElement("p");
            messageText.textContent = message;
            messageElement.appendChild(messageText);

            const timestamp = document.createElement("time");
            timestamp.className = "chatbot-timestamp";
            timestamp.dateTime = new Date().toISOString();
            timestamp.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            messageElement.appendChild(timestamp);

            if (link) {
                const linkElement = document.createElement("a");
                linkElement.className = "chatbot-link";
                linkElement.href = link.url;
                linkElement.textContent = link.label;
                messageElement.appendChild(linkElement);
            }

            messages.appendChild(messageElement);
            scrollToLatest();
            return messageElement;
        }

        function scrollToLatest() {
            shouldFollowMessages = true;
            scrollLatest.hidden = true;
            messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
        }

        function addTypingIndicator(messageElement) {
            const dots = document.createElement("span");
            dots.className = "chatbot-typing";
            dots.setAttribute("role", "status");
            dots.setAttribute("aria-label", "Assistant is typing");
            for (let index = 0; index < 3; index += 1) {
                dots.appendChild(document.createElement("i"));
            }
            const skeleton = document.createElement("div");
            skeleton.className = "chatbot-skeleton";
            skeleton.setAttribute("aria-hidden", "true");
            ["wide", "medium", "short"].forEach((size) => {
                const line = document.createElement("span");
                line.className = size;
                skeleton.appendChild(line);
            });
            const placeholder = messageElement.querySelector(":scope > p");
            const loading = document.createElement("div");
            loading.className = "chatbot-loading";
            loading.append(dots, skeleton);
            if (placeholder) placeholder.replaceWith(loading);
            else messageElement.appendChild(loading);
        }

        function addFeedbackControls(messageElement, message) {
            const controls = document.createElement("div");
            controls.className = "chatbot-feedback";
            const copyButton = document.createElement("button");
            copyButton.type = "button";
            copyButton.textContent = "Copy";
            copyButton.setAttribute("aria-label", "Copy assistant message");
            copyButton.addEventListener("click", async () => {
                const content = typeof message === "string"
                    ? message
                    : (conversation.slice().reverse().find((item) => item.role === "assistant") || {}).content;
                if (!content) return;
                try {
                    await navigator.clipboard.writeText(content);
                    showChatToast("Reply copied.");
                } catch (error) {
                    showChatToast("Could not copy this reply.");
                }
            });
            controls.appendChild(copyButton);
            [[1, "Helpful"], [-1, "Not helpful"]].forEach(([rating, label]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = rating === 1 ? "👍" : "👎";
                button.setAttribute("aria-label", label);
                button.addEventListener("click", async () => {
                    try {
                        let conversationId = currentConversationId;
                        if (signedInHistory && !conversationId) conversationId = await ensureServerConversation();
                        await requestApi("/api/chat/feedback", {
                            method: "POST",
                            body: JSON.stringify({ rating, ...(signedInHistory ? { conversation_id: conversationId } : {}) })
                        });
                        controls.querySelectorAll("button").forEach((control) => { control.disabled = true; });
                    } catch (error) {
                        // Feedback is optional; keep the reply available if saving fails.
                    }
                });
                controls.appendChild(button);
            });
            messageElement.appendChild(controls);
        }

        function followupSuggestions(reply) {
            const text = reply.toLowerCase();
            if (/resume|cv|skills gap|interview/.test(text)) {
                return ["Tailor my resume to a target role", "Practice interview questions", "Identify my skills gaps"];
            }
            if (/internship/.test(text)) return ["Show internship application tips", "Help me prepare for an internship", "Review my resume"];
            if (/company|startup/.test(text)) return ["Compare companies", "Explore verified startups", "Find roles at these companies"];
            if (/job|role|career/.test(text)) return ["Help me tailor my resume", "Prepare for an interview", "Find internships"];
            return ["Find jobs", "Find internships", "Get resume tips"];
        }

        function addFollowupChips(messageElement, reply) {
            const group = document.createElement("div");
            group.className = "chatbot-followups";
            group.setAttribute("aria-label", "Suggested follow-up questions");
            followupSuggestions(reply).slice(0, 3).forEach((question) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = question;
                button.dataset.question = question;
                group.appendChild(button);
            });
            messageElement.appendChild(group);
        }

        async function ensureServerConversation() {
            if (currentConversationId) return currentConversationId;
            const response = await requestApi("/api/chat/conversations", {
                method: "POST", body: JSON.stringify({ title: "New chat", mode: chatMode })
            });
            if (!response.ok) throw new Error("Could not save this conversation");
            const result = await response.json();
            currentConversationId = result.id;
            return currentConversationId;
        }

        async function persistServerExchange(userMessage, assistantMessage) {
            if (!signedInHistory) return;
            try {
                const id = await ensureServerConversation();
                await requestApi(`/api/chat/conversations/${encodeURIComponent(id)}/messages`, {
                    method: "POST",
                    body: JSON.stringify({ messages: [
                        { role: "user", content: userMessage },
                        { role: "assistant", content: assistantMessage }
                    ] })
                });
                loadServerHistory(true);
            } catch (error) {
                // The current tab's conversation remains available if persistence is offline.
            }
        }

        function normalizeChatMarkup(message) {
            return message
                .replace(/\\+&lt;br\s*\/?&gt;/gi, "\n")
                .replace(/\\+<br\s*\/?>/gi, "\n")
                .replace(/&lt;br\s*\/?&gt;/gi, "\n");
        }

        async function renderAssistantMessage(messageElement, message) {
            const source = normalizeChatMarkup(message);
            const content = document.createElement("div");
            content.className = "chatbot-rich-content";

            try {
                await markdownLibrariesReady;
                if (!window.marked || typeof window.marked.parse !== "function" ||
                    !window.DOMPurify || typeof window.DOMPurify.sanitize !== "function") {
                    throw new Error("Markdown renderer is unavailable");
                }

                const generatedHtml = window.marked.parse(source, {
                    gfm: true,
                    breaks: true
                });
                const safeFragment = window.DOMPurify.sanitize(generatedHtml, {
                    RETURN_DOM_FRAGMENT: true,
                    ALLOWED_TAGS: [
                        "a", "blockquote", "br", "code", "del", "em", "h1", "h2",
                        "h3", "h4", "h5", "h6", "hr", "li", "ol", "p", "pre",
                        "strong", "table", "tbody", "td", "th", "thead", "tr", "ul"
                    ],
                    ALLOWED_ATTR: ["href", "title", "colspan", "rowspan"]
                });

                safeFragment.querySelectorAll("table").forEach((table) => {
                    const wrapper = document.createElement("div");
                    wrapper.className = "chatbot-table-wrap";
                    table.parentNode.insertBefore(wrapper, table);
                    wrapper.appendChild(table);
                });
                content.replaceChildren(safeFragment);
            } catch (error) {
                // If the pinned renderer or sanitizer cannot load, show plain text safely.
                const fallback = document.createElement("p");
                fallback.textContent = source;
                content.appendChild(fallback);
            }

            messageElement.querySelectorAll(":scope > .chatbot-rich-content, :scope > .chatbot-loading, :scope > .chatbot-typing, :scope > p")
                .forEach((node) => node.remove());
            const timestamp = messageElement.querySelector(":scope > .chatbot-timestamp");
            messageElement.insertBefore(content, timestamp || null);
            return content;
        }

        function addListingCards(messageElement, listings, requestMessage) {
            if (!Array.isArray(listings)) return;
            const internshipOnly = /\binternships?\b/i.test(String(requestMessage || ""));
            const visibleListings = internshipOnly
                ? listings.filter((listing) => listing && listing.category === "internship")
                : listings;
            if (!visibleListings.length) return;
            const cards = document.createElement("div");
            cards.className = "chatbot-listings";

            visibleListings.slice(0, 5).forEach((listing, index) => {
                if (!listing || typeof listing !== "object") return;
                let applicationUrl = null;
                try {
                    const candidate = new URL(listing.application_url);
                    if (candidate.protocol === "https:") applicationUrl = candidate;
                } catch (error) {
                }

                const card = document.createElement("article");
                card.className = "chatbot-listing-card";
                if (index > 2) card.hidden = true;
                const badge = document.createElement("span");
                badge.className = "chatbot-company-badge";
                badge.textContent = typeof listing.company_initial === "string" && listing.company_initial
                    ? listing.company_initial : String(listing.company || "?").slice(0, 1).toUpperCase();
                badge.setAttribute("aria-hidden", "true");
                card.appendChild(badge);
                const title = document.createElement("strong");
                title.className = "chatbot-listing-title";
                title.textContent = typeof listing.title === "string" ? listing.title : "Opportunity";
                card.appendChild(title);

                const details = document.createElement("p");
                details.className = "chatbot-listing-details";
                details.textContent = [listing.company, listing.location, listing.work_mode]
                    .filter((value) => typeof value === "string" && value.trim())
                    .join(" · ");
                card.appendChild(details);

                if (applicationUrl) {
                    const applyLink = document.createElement("a");
                    applyLink.className = "chatbot-listing-apply";
                    applyLink.href = applicationUrl.href;
                    applyLink.textContent = "Apply";
                    applyLink.target = "_blank";
                    applyLink.rel = "noopener noreferrer";
                    card.appendChild(applyLink);
                }
                if (listing.salary_label) {
                    const salary = document.createElement("span");
                    salary.className = "chatbot-listing-salary";
                    salary.textContent = listing.salary_label;
                    card.appendChild(salary);
                }

                if (typeof listing.opportunity_id === "string" && listing.opportunity_id) {
                    const saveButton = document.createElement("button");
                    saveButton.type = "button";
                    saveButton.className = "chatbot-save-listing";
                    const knownSaved = window.CareerConnect.savedOpportunityIds;
                    const isAlreadySaved = Array.isArray(knownSaved) && knownSaved.includes(listing.opportunity_id);
                    saveButton.textContent = isAlreadySaved ? "Saved" : "Save";
                    saveButton.setAttribute("aria-pressed", String(isAlreadySaved));
                    window.CareerConnect.loadSavedOpportunities().then((savedIds) => {
                        const saved = savedIds.includes(listing.opportunity_id);
                        saveButton.textContent = saved ? "Saved" : "Save";
                        saveButton.setAttribute("aria-pressed", String(saved));
                    }).catch(() => {});
                    saveButton.addEventListener("click", async () => {
                        try {
                            const isSaved = await window.CareerConnect.toggleSavedOpportunity(listing.opportunity_id);
                            if (isSaved === false) return;
                            saveButton.textContent = isSaved ? "Saved" : "Save";
                            saveButton.setAttribute("aria-pressed", String(isSaved));
                            showChatToast(isSaved ? "Opportunity saved to your account." : "Opportunity removed from saved items.");
                        } catch (error) {
                            window.CareerConnect.showToast("Could not save this opportunity. Please try again.");
                        }
                    });
                    card.appendChild(saveButton);

                    const actions = document.createElement("div");
                    actions.className = "chatbot-listing-actions";
                    const trackButton = document.createElement("button");
                    trackButton.type = "button";
                    trackButton.className = "chatbot-save-listing";
                    trackButton.textContent = "Track";
                    trackButton.addEventListener("click", async () => {
                        try {
                            const response = await requestApi("/api/me/applications", {
                                method: "POST",
                                body: JSON.stringify({ opportunity_id: listing.opportunity_id,
                                    title: listing.title || "Opportunity", company: listing.company || "CareerConnect",
                                    application_url: applicationUrl ? applicationUrl.href : "", status: "saved", notes: "Tracked from CareerConnect chat." })
                            });
                            const result = await response.json().catch(() => ({}));
                            if (!response.ok) throw new Error(result.error || "Sign in to track this opportunity.");
                            showChatToast("Application added to your tracker as Saved.");
                        } catch (error) {
                            showChatToast(error.message || "Could not track this application.");
                        }
                    });
                    actions.appendChild(trackButton);
                    const detailsLink = document.createElement("a");
                    detailsLink.className = "chatbot-save-listing chatbot-details-link";
                    detailsLink.href = "job-details.html?" + (listing.category === "internship" ? "type=internship&" : "") +
                        "role=" + encodeURIComponent(listing.opportunity_id);
                    detailsLink.textContent = "Details";
                    actions.appendChild(detailsLink);
                    card.appendChild(actions);
                }
                cards.appendChild(card);
            });

            if (cards.querySelectorAll(".chatbot-listing-card").length > 3) {
                const moreButton = document.createElement("button");
                moreButton.type = "button";
                moreButton.className = "chatbot-show-more";
                moreButton.textContent = "Show more";
                moreButton.addEventListener("click", () => {
                    cards.querySelectorAll(".chatbot-listing-card[hidden]").forEach((card) => { card.hidden = false; });
                    moreButton.remove();
                });
                cards.appendChild(moreButton);
            }
            if (cards.childElementCount) messageElement.appendChild(cards);
        }

        function showChatToast(message) {
            const toast = document.createElement("div");
            toast.className = "chatbot-action-toast";
            toast.setAttribute("role", "status");
            toast.textContent = message;
            messages.appendChild(toast);
            window.setTimeout(() => toast.remove(), 3600);
            scrollToLatest();
        }

        function getNavigationLink(message) {
            const text = message.toLowerCase();
            if (/\binternships?\b/.test(text)) {
                return { label: "Browse internships", url: "internships.html" };
            }
            if (/\b(jobs?|vacancies|job openings|job listings|open roles)\b/.test(text)) {
                return { label: "Browse jobs", url: "jobs.html" };
            }
            if (/\bstartups?\b/.test(text)) {
                return { label: "Explore startups", url: "startups.html" };
            }
            if (/\b(companies|company profiles?)\b/.test(text)) {
                return { label: "Explore companies", url: "companies.html" };
            }
            if (/\b(register|sign up|create an? account)\b/.test(text)) {
                return { label: "Create an account", url: "register.html" };
            }
            if (/\b(log ?in|sign in)\b/.test(text)) {
                return { label: "Login", url: "login.html" };
            }
            if (/\b(dashboard|profile|account settings|account help)\b/.test(text)) {
                return { label: "Open dashboard", url: "dashboard.html" };
            }
            if (/\b(application form|submit an application|apply for (?:this )?(?:job|internship))\b/.test(text)) {
                return { label: "Open application form", url: "apply.html" };
            }
            return null;
        }

        async function sendMessage(message) {
            const cleanedMessage = message.trim();
            if (!cleanedMessage || isSending || isRestoring) return;

            addMessage(cleanedMessage, "user");
            input.value = "";
            charCount.textContent = "";
            charCount.hidden = true;
            input.style.height = "auto";
            quickActions.hidden = true;
            conversation.push({ role: "user", content: cleanedMessage });
            while (conversation.length > 18) conversation.shift();
            persistConversation();
            const pendingMessage = addMessage("", "bot");
            addTypingIndicator(pendingMessage);
            isSending = true;
            setEyesThinking(true);
            sendButton.classList.add("is-stop");
            sendButton.setAttribute("aria-label", "Stop response");
            sendButton.title = "Stop response";
            sendButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
            activeController = new AbortController();

            try {
                let serverConversationId = currentConversationId;
                if (signedInHistory && !serverConversationId) {
                    try { serverConversationId = await ensureServerConversation(); } catch (error) {}
                }
                const requestBody = JSON.stringify({ messages: conversation.slice(-18), mode: chatMode,
                    ...(serverConversationId ? { conversation_id: serverConversationId } : {}) });
                let response = null;
                let reply = "";
                let listings = [];
                try {
                    response = await requestApi("/api/chat/stream", {
                        method: "POST", body: requestBody, signal: activeController.signal
                    });
                } catch (error) {
                    if (error.name === "AbortError") throw error;
                    const result = await requestChatJson(requestBody, activeController.signal);
                    reply = result.reply;
                    listings = result.listings;
                }
                if (response && !response.ok) {
                    const errorResult = await response.json().catch(() => ({}));
                    if ([404, 405, 501].includes(response.status)) {
                        const result = await requestChatJson(requestBody, activeController.signal);
                        reply = result.reply;
                        listings = result.listings;
                    } else {
                        throw new Error(errorResult.error || "The assistant could not answer right now.");
                    }
                } else if (response && response.body && response.body.getReader) {
                    const reader = response.body.getReader();
                    const decoder = new TextDecoder();
                    let buffer = "";
                    let renderQueued = false;
                    const renderStreamedReply = () => {
                        renderQueued = false;
                        if (reply) renderAssistantMessage(pendingMessage, reply);
                        if (shouldFollowMessages) messages.scrollTop = messages.scrollHeight;
                    };
                    while (true) {
                        const chunk = await reader.read();
                        if (chunk.done) break;
                        buffer += decoder.decode(chunk.value, { stream: true });
                        const events = buffer.split("\n\n");
                        buffer = events.pop() || "";
                        for (const event of events) {
                            const dataLine = event.split("\n").find((line) => line.startsWith("data:"));
                            if (!dataLine) continue;
                            let frame;
                            try { frame = JSON.parse(dataLine.slice(5).trim()); } catch (error) { continue; }
                            if (frame.type === "token" && typeof frame.token === "string") {
                                reply += frame.token;
                                if (!renderQueued) {
                                    renderQueued = true;
                                    window.requestAnimationFrame(renderStreamedReply);
                                }
                            } else if (frame.type === "done") {
                                listings = frame.listings;
                            } else if (frame.type === "error") {
                                throw new Error(frame.error || "The assistant could not answer right now.");
                            }
                        }
                    }
                    if (!reply) throw new Error("The assistant returned an empty response.");
                    await renderAssistantMessage(pendingMessage, reply);
                } else if (response) {
                    const result = await requestChatJson(requestBody, activeController.signal);
                    reply = result.reply;
                    listings = result.listings;
                }

                await renderAssistantMessage(pendingMessage, reply);
                addListingCards(pendingMessage, listings, cleanedMessage);
                conversation.push({ role: "assistant", content: reply });
                while (conversation.length > 18) conversation.shift();
                persistConversation();
                await persistServerExchange(cleanedMessage, reply);
                addFeedbackControls(pendingMessage, reply);
                addFollowupChips(pendingMessage, reply);
                const navigationLink = getNavigationLink(cleanedMessage) || getNavigationLink(reply);
                if (navigationLink && !pendingMessage.querySelector("a")) {
                    const linkElement = document.createElement("a");
                    linkElement.className = "chatbot-link";
                    linkElement.href = navigationLink.url;
                    linkElement.textContent = navigationLink.label;
                    pendingMessage.appendChild(linkElement);
                }
                if (shouldFollowMessages) messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
            } catch (error) {
                const errorText = document.createElement("p");
                errorText.className = "chatbot-error-text";
                errorText.textContent = error.name === "AbortError"
                    ? "Response stopped. You can send another message."
                    : (error.message || "The assistant is temporarily unavailable. Please try again.");
                pendingMessage.replaceChildren(errorText);
                const retryButton = document.createElement("button");
                retryButton.type = "button";
                retryButton.className = "chatbot-retry";
                retryButton.textContent = "Retry";
                retryButton.dataset.retry = cleanedMessage;
                pendingMessage.appendChild(retryButton);
            } finally {
                isSending = false;
                activeController = null;
                setEyesThinking(false);
                sendButton.disabled = false;
                sendButton.classList.remove("is-stop");
                sendButton.setAttribute("aria-label", "Send message");
                sendButton.title = "Send";
                sendButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
                input.focus();
            }
        }

        messages.addEventListener("click", (event) => {
            if (isSending) return;
            const retry = event.target.closest("button[data-retry]");
            if (retry) {
                const retryMessage = retry.dataset.retry;
                const userMessages = messages.querySelectorAll(".user-message");
                const lastUser = userMessages[userMessages.length - 1];
                if (lastUser) lastUser.remove();
                if (conversation.length && conversation[conversation.length - 1].role === "user") conversation.pop();
                sendMessage(retryMessage);
                return;
            }
            const button = event.target.closest("button[data-question]");
            if (button) sendMessage(button.dataset.question);
        });

        launcher.addEventListener("click", openChat);
        closeButton.addEventListener("click", closeChat);
        newChatButton.addEventListener("click", clearConversation);
        historyToggle.addEventListener("click", () => {
            historyPanel.hidden = !historyPanel.hidden;
            historyToggle.setAttribute("aria-expanded", String(!historyPanel.hidden));
            historyToggle.setAttribute("aria-label", historyPanel.hidden ? "Show chat history" : "Hide chat history");
            historyToggle.title = historyPanel.hidden ? "History" : "Hide history";
        });
        input.addEventListener("input", () => {
            input.style.height = "auto";
            input.style.height = Math.min(input.scrollHeight, 132) + "px";
            const nearLimit = input.value.length >= 440;
            charCount.hidden = !nearLimit;
            charCount.textContent = nearLimit ? `${input.value.length}/500` : "";
        });

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            if (isSending) {
                if (activeController) activeController.abort();
                return;
            }
            sendMessage(input.value);
        });

        quickActions.addEventListener("click", (event) => {
            if (isSending) return;
            const button = event.target.closest("[data-question]");
            if (!button) return;
            if (button.dataset.mode === "interview_prep") {
                clearConversation();
                chatMode = "interview_prep";
            }
            sendMessage(button.dataset.question);
        });

        document.addEventListener("keydown", (event) => {
            if (
                event.key === "Escape" &&
                chatWindow.classList.contains("active")
            ) {
                closeChat();
                event.preventDefault();
                return;
            }
            if (event.key === "Enter" && event.target === input && !event.shiftKey) {
                event.preventDefault();
                if (isSending) {
                    if (activeController) activeController.abort();
                } else {
                    sendMessage(input.value);
                }
                return;
            }
            if (event.key === "Tab" && chatWindow.classList.contains("active")) {
                const focusable = Array.from(chatWindow.querySelectorAll(
                    'button:not([disabled]):not([hidden]), a[href], textarea:not([disabled])'
                )).filter((element) => element.offsetParent !== null);
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });

        messages.addEventListener("scroll", () => {
            const away = messages.scrollHeight - messages.scrollTop - messages.clientHeight > 120;
            shouldFollowMessages = !away;
            scrollLatest.hidden = !away;
        }, { passive: true });
        scrollLatest.addEventListener("click", scrollToLatest);
        restoreConversation();
        loadWelcomeGreeting();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeChatbot);
    } else {
        initializeChatbot();
    }

})();
