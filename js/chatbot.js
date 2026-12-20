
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
                        <div class="chatbot-avatar"></div>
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

                <div
                    class="chatbot-messages"
                    id="chatbot-messages"
                    aria-live="polite"
                    aria-relevant="additions text">
                </div>

                <div class="chatbot-quick-actions" id="chatbot-quick-actions">
                    <button type="button" data-question="Find jobs">Browse jobs</button>
                    <button type="button" data-question="Find internships">Internships</button>
                    <button type="button" data-question="Help me improve my resume and identify skills gaps for my target role.">Resume tips</button>
                    <button type="button" data-question="I need help with my CareerConnect account.">Account help</button>
                </div>

                <form class="chatbot-input-area" id="chatbot-form">
                    <input
                        type="text"
                        id="chatbot-input"
                        placeholder="Ask me something..."
                        maxlength="500"
                        autocomplete="off"
                        aria-label="Type your message"
                        required>
                    <span class="chatbot-char-count" id="chatbot-char-count" aria-live="off">0/500</span>
                    <button class="chatbot-send" type="submit" aria-label="Send message"><span aria-hidden="true">↑</span></button>
                    <button class="chatbot-stop" id="chatbot-stop" type="button" hidden>Stop</button>
                </form>
            </section>
        `;

        document.body.appendChild(root);

        const launcher = root.querySelector("#chatbot-launcher");
        const avatar = root.querySelector(".chatbot-avatar");
        const chatWindow = root.querySelector("#chatbot-window");
        const closeButton = root.querySelector("#chatbot-close");
        const newChatButton = root.querySelector("#chatbot-new-chat");
        const historyToggle = root.querySelector("#chatbot-history-toggle");
        const historyPanel = root.querySelector("#chatbot-history");
        const messages = root.querySelector("#chatbot-messages");
        const form = root.querySelector("#chatbot-form");
        const input = root.querySelector("#chatbot-input");
        const quickActions = root.querySelector("#chatbot-quick-actions");
        const charCount = root.querySelector("#chatbot-char-count");
        const stopButton = root.querySelector("#chatbot-stop");
        const sendButton = form.querySelector("button[type=\"submit\"]");
        const conversation = [];
        const storageKey = "careerconnect-chat-history";
        let isSending = false;
        let isRestoring = true;
        let activeController = null;
        let currentConversationId = null;
        let signedInHistory = false;

        function createEyeIcon(className) {
            const namespace = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(namespace, "svg");
            svg.setAttribute("viewBox", "0 0 100 60");
            svg.setAttribute("class", className);
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("focusable", "false");

            const pupils = [];
            [30, 70].forEach((centerX) => {
                const eye = document.createElementNS(namespace, "g");
                eye.setAttribute("class", "chatbot-eye-unit");

                const oval = document.createElementNS(namespace, "ellipse");
                oval.setAttribute("class", "chatbot-eye-oval");
                oval.setAttribute("cx", String(centerX));
                oval.setAttribute("cy", "30");
                oval.setAttribute("rx", "14");
                oval.setAttribute("ry", "18");
                eye.appendChild(oval);
                pupils.push({ element: oval, centerX: centerX });
                svg.appendChild(eye);
            });
            return { svg: svg, pupils: pupils };
        }

        const launcherEyes = createEyeIcon("chatbot-eye-icon chatbot-launcher-eyes");
        const avatarEyes = createEyeIcon("chatbot-eye-icon chatbot-avatar-eyes");
        launcher.appendChild(launcherEyes.svg);
        avatar.appendChild(avatarEyes.svg);

        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const touchDevice = window.matchMedia("(hover: none), (pointer: coarse)").matches;
        let animationFrame = 0;
        let blinkTimer = 0;
        let idleTimer = 0;
        let blinkEndTimer = 0;
        let lastPointerMove = performance.now();
        let pointerX = window.innerWidth / 2;
        let pointerY = window.innerHeight / 2;
        let targetX = 0;
        let targetY = 0;
        let pupilX = 0;
        let pupilY = 0;
        let eyesThinking = false;
        let animationRunning = false;
        let destroyed = false;

        function randomBetween(minimum, maximum) {
            return minimum + Math.random() * (maximum - minimum);
        }

        function setEyesHappy(happy) {
            launcherEyes.svg.classList.toggle("is-happy", happy);
            avatarEyes.svg.classList.toggle("is-happy", happy);
        }

        function setEyesThinking(thinking) {
            eyesThinking = thinking;
            if (!thinking) {
                targetX = 0;
                targetY = 0;
            }
            launcherEyes.svg.classList.toggle("is-thinking", thinking);
            avatarEyes.svg.classList.toggle("is-thinking", thinking);
        }

        function drawPupils() {
            const offsetX = Math.max(-4.2, Math.min(4.2, pupilX));
            const offsetY = Math.max(-4.2, Math.min(4.2, pupilY));
            launcherEyes.pupils.forEach((pupil) => {
                pupil.element.setAttribute("cx", String(pupil.centerX + offsetX));
                pupil.element.setAttribute("cy", String(30 + offsetY));
            });
            avatarEyes.pupils.forEach((pupil) => {
                pupil.element.setAttribute("cx", String(pupil.centerX + offsetX * .72));
                pupil.element.setAttribute("cy", String(30 + offsetY * .72));
            });
        }

        function animateEyes() {
            animationRunning = false;
            if (destroyed || document.hidden || reduceMotion.matches) return;
            animationRunning = true;
            const now = performance.now();

            if (eyesThinking) {
                targetX = Math.sin(now / 360) * 3.5;
                targetY = -4.2;
            } else if (!touchDevice && now - lastPointerMove < 2000) {
                const rect = launcher.getBoundingClientRect();
                [targetX, targetY] = launcherEyes.pupils.reduce((vector, pupil) => {
                    const eyeX = rect.left + rect.width * pupil.centerX / 100;
                    const eyeY = rect.top + rect.height / 2;
                    const dx = pointerX - eyeX;
                    const dy = pointerY - eyeY;
                    const distance = Math.hypot(dx, dy) || 1;
                    vector[0] += (dx / distance) * 4.2;
                    vector[1] += (dy / distance) * 4.2;
                    return vector;
                }, [0, 0]);
                targetX /= launcherEyes.pupils.length;
                targetY /= launcherEyes.pupils.length;
                targetX = Math.max(-4.2, Math.min(4.2, targetX));
                targetY = Math.max(-4.2, Math.min(4.2, targetY));
            }

            pupilX += (targetX - pupilX) * .18;
            pupilY += (targetY - pupilY) * .18;
            drawPupils();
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
                avatarEyes.svg.classList.add("is-blinking");
                blinkEndTimer = window.setTimeout(() => {
                    launcherEyes.svg.classList.remove("is-blinking");
                    avatarEyes.svg.classList.remove("is-blinking");
                    scheduleBlink();
                }, 120);
            }, randomBetween(3000, 6000));
        }

        function scheduleIdleGlance() {
            window.clearTimeout(idleTimer);
            if (destroyed || document.hidden || reduceMotion.matches) return;
            idleTimer = window.setTimeout(() => {
                if (touchDevice || performance.now() - lastPointerMove >= 2000) {
                    targetX = randomBetween(-4.2, 4.2);
                    targetY = randomBetween(-4.2, 4.2);
                }
                scheduleIdleGlance();
            }, randomBetween(2000, 4000));
        }

        function handlePointerMove(event) {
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
                avatarEyes.svg.classList.remove("is-blinking");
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
                pupilX = 0;
                pupilY = 0;
                targetX = 0;
                targetY = 0;
                drawPupils();
                launcherEyes.svg.classList.remove("is-blinking");
                avatarEyes.svg.classList.remove("is-blinking");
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
                window.sessionStorage.setItem(storageKey, JSON.stringify(conversation));
            } catch (error) {
                // Storage may be disabled or full; chat still works for this page.
            }
        }

        function addWelcomeMessage() {
            addMessage(
                "Hi! I'm your CareerConnect career guide. What are you working toward?",
                "bot"
            );
        }

        async function requestApi(path, options = {}) {
            return fetch(window.CareerConnect.apiUrl(path), {
                credentials: "include",
                ...options,
                headers: { "Content-Type": "application/json", ...(options.headers || {}) }
            });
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
                    addFeedbackControls(bubble);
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
                if (!Array.isArray(saved)) saved = [];
                const validMessages = saved.slice(-18).filter((message) =>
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
            setEyesHappy(true);
            input.focus();
        }

        function closeChat() {
            chatWindow.classList.remove("active");
            chatWindow.setAttribute("aria-hidden", "true");
            launcher.setAttribute("aria-expanded", "false");
            setEyesHappy(false);
            launcher.focus();
        }

        function addMessage(message, sender, link = null) {
            const messageElement = document.createElement("div");
            messageElement.className =
                `chat-message ${sender === "user" ? "user-message" : "bot-message"}`;

            if (sender === "bot") {
                const avatarDot = document.createElement("span");
                avatarDot.className = "chatbot-message-avatar";
                avatarDot.setAttribute("aria-hidden", "true");
                avatarDot.appendChild(createEyeIcon("chatbot-eye-icon chatbot-message-eyes").svg);
                messageElement.appendChild(avatarDot);
            }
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
            messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
            return messageElement;
        }

        function addTypingIndicator(messageElement) {
            const dots = document.createElement("span");
            dots.className = "chatbot-typing";
            dots.setAttribute("role", "status");
            dots.setAttribute("aria-label", "Assistant is typing");
            for (let index = 0; index < 3; index += 1) {
                dots.appendChild(document.createElement("i"));
            }
            const placeholder = messageElement.querySelector(":scope > p");
            if (placeholder) placeholder.replaceWith(dots);
            else messageElement.appendChild(dots);
        }

        function addFeedbackControls(messageElement) {
            const controls = document.createElement("div");
            controls.className = "chatbot-feedback";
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
                method: "POST", body: JSON.stringify({ title: "New chat" })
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

            messageElement.querySelectorAll(":scope > .chatbot-rich-content, :scope > .chatbot-typing, :scope > p")
                .forEach((node) => node.remove());
            const timestamp = messageElement.querySelector(":scope > .chatbot-timestamp");
            messageElement.insertBefore(content, timestamp || null);
            return content;
        }

        function addListingCards(messageElement, listings) {
            if (!Array.isArray(listings)) return;
            const cards = document.createElement("div");
            cards.className = "chatbot-listings";

            listings.slice(0, 3).forEach((listing) => {
                if (!listing || typeof listing !== "object") return;
                let applicationUrl;
                try {
                    applicationUrl = new URL(listing.application_url);
                } catch (error) {
                    return;
                }
                if (applicationUrl.protocol !== "https:") return;

                const card = document.createElement("article");
                card.className = "chatbot-listing-card";
                const title = document.createElement("strong");
                title.className = "chatbot-listing-title";
                title.textContent = typeof listing.title === "string" ? listing.title : "Opportunity";
                card.appendChild(title);

                const details = document.createElement("p");
                details.className = "chatbot-listing-details";
                details.textContent = [listing.company, listing.location]
                    .filter((value) => typeof value === "string" && value.trim())
                    .join(" · ");
                card.appendChild(details);

                const applyLink = document.createElement("a");
                applyLink.className = "chatbot-listing-apply";
                applyLink.href = applicationUrl.href;
                applyLink.textContent = "Apply";
                applyLink.target = "_blank";
                applyLink.rel = "noopener noreferrer";
                card.appendChild(applyLink);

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
                        } catch (error) {
                            window.CareerConnect.showToast("Could not save this opportunity. Please try again.");
                        }
                    });
                    card.appendChild(saveButton);
                }
                cards.appendChild(card);
            });

            if (cards.childElementCount) messageElement.appendChild(cards);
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
            charCount.textContent = "0/500";
            quickActions.hidden = true;
            conversation.push({ role: "user", content: cleanedMessage });
            while (conversation.length > 18) conversation.shift();
            persistConversation();
            const pendingMessage = addMessage("", "bot");
            addTypingIndicator(pendingMessage);
            isSending = true;
            setEyesThinking(true);
            sendButton.disabled = true;
            stopButton.hidden = false;
            activeController = new AbortController();

            try {
                const requestBody = JSON.stringify({ messages: conversation.slice(-18) });
                let response = await requestApi("/api/chat/stream", {
                    method: "POST", body: requestBody, signal: activeController.signal
                });
                let reply = "";
                let listings = [];
                if (!response.ok) {
                    const errorResult = await response.json().catch(() => ({}));
                    if (response.status === 404 || response.status === 501) {
                        response = await requestApi("/api/chat", {
                            method: "POST", body: requestBody, signal: activeController.signal
                        });
                        const result = await response.json();
                        if (!response.ok || typeof result.reply !== "string") {
                            throw new Error(result.error || "The assistant could not answer right now.");
                        }
                        reply = result.reply;
                        listings = result.listings;
                    } else {
                        throw new Error(errorResult.error || "The assistant could not answer right now.");
                    }
                } else if (response.body && response.body.getReader) {
                    const reader = response.body.getReader();
                    const decoder = new TextDecoder();
                    let buffer = "";
                    let renderQueued = false;
                    const renderStreamedReply = () => {
                        renderQueued = false;
                        if (reply) renderAssistantMessage(pendingMessage, reply);
                        messages.scrollTop = messages.scrollHeight;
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
                } else {
                    const fallbackResponse = await requestApi("/api/chat", {
                        method: "POST", body: requestBody, signal: activeController.signal
                    });
                    const result = await fallbackResponse.json();
                    if (!fallbackResponse.ok || typeof result.reply !== "string") {
                        throw new Error(result.error || "The assistant could not answer right now.");
                    }
                    reply = result.reply;
                    listings = result.listings;
                }

                await renderAssistantMessage(pendingMessage, reply);
                addListingCards(pendingMessage, listings);
                conversation.push({ role: "assistant", content: reply });
                while (conversation.length > 18) conversation.shift();
                persistConversation();
                await persistServerExchange(cleanedMessage, reply);
                addFeedbackControls(pendingMessage);
                addFollowupChips(pendingMessage, reply);
                const navigationLink = getNavigationLink(cleanedMessage) || getNavigationLink(reply);
                if (navigationLink && !pendingMessage.querySelector("a")) {
                    const linkElement = document.createElement("a");
                    linkElement.className = "chatbot-link";
                    linkElement.href = navigationLink.url;
                    linkElement.textContent = navigationLink.label;
                    pendingMessage.appendChild(linkElement);
                }
            } catch (error) {
                const errorText = document.createElement("p");
                errorText.className = "chatbot-error-text";
                errorText.textContent = error.name === "AbortError"
                    ? "Response stopped. You can send another message."
                    : (error.message || "The assistant is temporarily unavailable. Please try again.");
                pendingMessage.replaceChildren(errorText);
            } finally {
                isSending = false;
                activeController = null;
                setEyesThinking(false);
                sendButton.disabled = false;
                stopButton.hidden = true;
                input.focus();
            }
        }

        messages.addEventListener("click", (event) => {
            if (isSending) return;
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
        stopButton.addEventListener("click", () => {
            if (activeController) activeController.abort();
        });
        input.addEventListener("input", () => {
            charCount.textContent = `${input.value.length}/500`;
        });

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            sendMessage(input.value);
        });

        quickActions.addEventListener("click", (event) => {
            if (isSending) return;
            const button = event.target.closest("[data-question]");
            if (!button) return;

            sendMessage(button.dataset.question);
        });

        document.addEventListener("keydown", (event) => {
            if (
                event.key === "Escape" &&
                chatWindow.classList.contains("active")
            ) {
                closeChat();
            }
        });

        restoreConversation();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeChatbot);
    } else {
        initializeChatbot();
    }

})();
