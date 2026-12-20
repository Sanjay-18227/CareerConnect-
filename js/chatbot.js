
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
                            <div class="chatbot-status">Online · Career Guide</div>
                        </div>
                    </div>

                    <button
                        class="chatbot-clear"
                        id="chatbot-clear"
                        type="button"
                        aria-label="Clear chat history">Clear chat</button>

                    <button
                        class="chatbot-close"
                        id="chatbot-close"
                        type="button"
                        aria-label="Close chatbot">
                        &times;
                    </button>
                </header>

                <div
                    class="chatbot-messages"
                    id="chatbot-messages"
                    aria-live="polite"
                    aria-relevant="additions">
                </div>

                <div class="chatbot-quick-actions" id="chatbot-quick-actions">
                    <button type="button" data-question="Find jobs">Find jobs</button>
                    <button type="button" data-question="Find internships">Find internships</button>
                    <button type="button" data-question="Account help">Account help</button>
                    <button type="button" data-question="Help me improve my resume and identify skills gaps for my target role.">Resume tips</button>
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

                    <button class="chatbot-send" type="submit">Send</button>
                </form>
            </section>
        `;

        document.body.appendChild(root);

        const launcher = root.querySelector("#chatbot-launcher");
        const avatar = root.querySelector(".chatbot-avatar");
        const chatWindow = root.querySelector("#chatbot-window");
        const closeButton = root.querySelector("#chatbot-close");
        const clearButton = root.querySelector("#chatbot-clear");
        const messages = root.querySelector("#chatbot-messages");
        const form = root.querySelector("#chatbot-form");
        const input = root.querySelector("#chatbot-input");
        const quickActions = root.querySelector("#chatbot-quick-actions");
        const sendButton = form.querySelector("button[type=\"submit\"]");
        const conversation = [];
        const storageKey = "careerconnect-chat-history";
        let isSending = false;
        let isRestoring = true;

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

                const white = document.createElementNS(namespace, "ellipse");
                white.setAttribute("class", "chatbot-eye-white");
                white.setAttribute("cx", String(centerX));
                white.setAttribute("cy", "30");
                white.setAttribute("rx", "18");
                white.setAttribute("ry", "21");
                eye.appendChild(white);

                const pupil = document.createElementNS(namespace, "circle");
                pupil.setAttribute("class", "chatbot-eye-pupil");
                pupil.setAttribute("cx", String(centerX));
                pupil.setAttribute("cy", "28");
                pupil.setAttribute("r", "6");
                eye.appendChild(pupil);
                pupils.push({ element: pupil, centerX: centerX });

                const smile = document.createElementNS(namespace, "path");
                smile.setAttribute("class", "chatbot-eye-smile");
                smile.setAttribute("d", centerX === 30 ? "M15 35 Q30 45 45 35" : "M55 35 Q70 45 85 35");
                eye.appendChild(smile);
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
            launcherEyes.pupils.forEach((pupil) => {
                pupil.element.setAttribute("cx", String(pupil.centerX + pupilX));
                pupil.element.setAttribute("cy", String(28 + pupilY));
            });
            avatarEyes.pupils.forEach((pupil) => {
                pupil.element.setAttribute("cx", String(pupil.centerX + pupilX * .72));
                pupil.element.setAttribute("cy", String(28 + pupilY * .72));
            });
        }

        function animateEyes() {
            animationRunning = false;
            if (destroyed || document.hidden || reduceMotion.matches) return;
            animationRunning = true;
            const now = performance.now();

            if (eyesThinking) {
                targetX = Math.sin(now / 360) * 3.5;
                targetY = -5;
            } else if (!touchDevice && now - lastPointerMove < 2000) {
                const rect = launcher.getBoundingClientRect();
                [targetX, targetY] = launcherEyes.pupils.reduce((vector, pupil) => {
                    const eyeX = rect.left + rect.width * pupil.centerX / 100;
                    const eyeY = rect.top + rect.height / 2;
                    const dx = pointerX - eyeX;
                    const dy = pointerY - eyeY;
                    const distance = Math.hypot(dx, dy) || 1;
                    vector[0] += (dx / distance) * 5.2;
                    vector[1] += (dy / distance) * 5.2;
                    return vector;
                }, [0, 0]);
                targetX /= launcherEyes.pupils.length;
                targetY /= launcherEyes.pupils.length;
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
                    targetX = randomBetween(-4.5, 4.5);
                    targetY = randomBetween(-3.5, 3.5);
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
                "Hi! Welcome to CareerConnect. I'm your career guide. Ask me about jobs, internships, companies or your account.",
                "bot"
            );
        }

        async function restoreConversation() {
            input.disabled = true;
            sendButton.disabled = true;
            clearButton.disabled = true;
            try {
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
                    return;
                }

                conversation.push(...validMessages);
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
                clearButton.disabled = false;
            }
        }

        function clearConversation() {
            if (isSending || isRestoring) return;
            conversation.length = 0;
            try {
                window.sessionStorage.removeItem(storageKey);
            } catch (error) {
                // Ignore unavailable browser storage.
            }
            messages.replaceChildren();
            addWelcomeMessage();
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

            // Use textContent so user messages cannot inject HTML.
            const messageText = document.createElement("p");
            messageText.textContent = message;
            messageElement.appendChild(messageText);

            if (link) {
                const linkElement = document.createElement("a");
                linkElement.className = "chatbot-link";
                linkElement.href = link.url;
                linkElement.textContent = link.label;
                messageElement.appendChild(linkElement);
            }

            messages.appendChild(messageElement);
            messages.scrollTop = messages.scrollHeight;
            return messageElement;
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

            messageElement.replaceChildren(content);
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
            conversation.push({ role: "user", content: cleanedMessage });
            while (conversation.length > 18) conversation.shift();
            persistConversation();
            const pendingMessage = addMessage("Thinking…", "bot");
            const pendingText = pendingMessage.querySelector("p");
            isSending = true;
            setEyesThinking(true);
            input.disabled = true;
            sendButton.disabled = true;

            try {
                const response = await fetch(window.CareerConnect.apiUrl("/api/chat"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ messages: conversation })
                });
                const result = await response.json();
                if (!response.ok || typeof result.reply !== "string") {
                    throw new Error(result.error || "The assistant could not answer right now.");
                }

                await renderAssistantMessage(pendingMessage, result.reply);
                addListingCards(pendingMessage, result.listings);
                conversation.push({ role: "assistant", content: result.reply });
                while (conversation.length > 18) conversation.shift();
                persistConversation();
                const navigationLink = getNavigationLink(cleanedMessage) || getNavigationLink(result.reply);
                if (navigationLink && !pendingMessage.querySelector("a")) {
                    const linkElement = document.createElement("a");
                    linkElement.className = "chatbot-link";
                    linkElement.href = navigationLink.url;
                    linkElement.textContent = navigationLink.label;
                    pendingMessage.appendChild(linkElement);
                }
            } catch (error) {
                pendingText.textContent = error.message || "The assistant is temporarily unavailable. Please try again.";
            } finally {
                isSending = false;
                setEyesThinking(false);
                input.disabled = false;
                sendButton.disabled = false;
                input.focus();
            }
        }

        launcher.addEventListener("click", openChat);
        closeButton.addEventListener("click", closeChat);
        clearButton.addEventListener("click", clearConversation);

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
