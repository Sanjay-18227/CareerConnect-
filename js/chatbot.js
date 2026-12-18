
(() => {
    function initializeChatbot() {
        // Prevent the chatbot from being added twice.
        if (document.getElementById("careerconnect-chatbot")) return;

        const root = document.createElement("div");
        root.id = "careerconnect-chatbot";

        root.innerHTML = `
            <button
                class="chatbot-launcher"
                id="chatbot-launcher"
                type="button"
                aria-label="Open CareerConnect Assistant"
                aria-controls="chatbot-window"
                aria-expanded="false">
                Chat
            </button>

            <section
                class="chatbot-window"
                id="chatbot-window"
                role="dialog"
                aria-label="CareerConnect Assistant"
                aria-hidden="true">

                <header class="chatbot-header">
                    <div class="chatbot-brand">
                        <div class="chatbot-avatar">CC</div>
                        <div>
                            <div class="chatbot-title">CareerConnect Assistant</div>
                            <div class="chatbot-status">Online · Career Guide</div>
                        </div>
                    </div>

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
        const chatWindow = root.querySelector("#chatbot-window");
        const closeButton = root.querySelector("#chatbot-close");
        const messages = root.querySelector("#chatbot-messages");
        const form = root.querySelector("#chatbot-form");
        const input = root.querySelector("#chatbot-input");
        const quickActions = root.querySelector("#chatbot-quick-actions");

        function openChat() {
            chatWindow.classList.add("active");
            chatWindow.setAttribute("aria-hidden", "false");
            launcher.setAttribute("aria-expanded", "true");
            input.focus();
        }

        function closeChat() {
            chatWindow.classList.remove("active");
            chatWindow.setAttribute("aria-hidden", "true");
            launcher.setAttribute("aria-expanded", "false");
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
        }

        function getBotResponse(message) {
            const text = message.toLowerCase();

            if (/^(hi|hello|hey|good morning|good evening)\b/.test(text)) {
                return {
                    text: "Hello! Welcome to CareerConnect. How can I help you today?"
                };
            }

            if (text.includes("internship")) {
                return {
                    text: "Explore internship opportunities and discover ways to gain practical experience.",
                    link: { label: "Browse internships", url: "internships.html" }
                };
            }

            if (
                text.includes("job") ||
                text.includes("career") ||
                text.includes("vacancy") ||
                text.includes("opening")
            ) {
                return {
                    text: "You can explore available job opportunities on CareerConnect.",
                    link: { label: "Browse jobs", url: "jobs.html" }
                };
            }

            if (text.includes("startup")) {
                return {
                    text: "Discover startups and learn more about emerging companies.",
                    link: { label: "Explore startups", url: "startups.html" }
                };
            }

            if (
                text.includes("company") ||
                text.includes("employer") ||
                text.includes("recruiter")
            ) {
                return {
                    text: "Explore companies and learn about their opportunities.",
                    link: { label: "Explore companies", url: "companies.html" }
                };
            }

            if (
                text.includes("register") ||
                text.includes("sign up") ||
                text.includes("create account")
            ) {
                return {
                    text: "Create your CareerConnect account to get started.",
                    link: { label: "Create an account", url: "register.html" }
                };
            }

            if (text.includes("login") || text.includes("sign in")) {
                return {
                    text: "Welcome back! Sign in to access your CareerConnect account.",
                    link: { label: "Login", url: "login.html" }
                };
            }

            if (
                text.includes("profile") ||
                text.includes("account help") ||
                text.includes("date of birth") ||
                text.includes("location") ||
                text.includes("address")
            ) {
                return {
                    text: "You can manage your account information and profile from your dashboard. Sign in first if required.",
                    link: { label: "Open dashboard", url: "dashboard.html" }
                };
            }

            if (
                text.includes("apply") ||
                text.includes("application")
            ) {
                return {
                    text: "To apply, browse a job or internship and follow the application instructions on its details page.",
                    link: { label: "Explore jobs", url: "jobs.html" }
                };
            }

            return {
                text: "I can help with jobs, internships, companies, startups and account navigation. What would you like to explore?"
            };
        }

        function sendMessage(message) {
            const cleanedMessage = message.trim();

            if (!cleanedMessage) return;

            addMessage(cleanedMessage, "user");
            input.value = "";

            const response = getBotResponse(cleanedMessage);

            // Small delay makes the conversation feel more natural.
            window.setTimeout(() => {
                addMessage(response.text, "bot", response.link || null);
            }, 350);
        }

        launcher.addEventListener("click", openChat);
        closeButton.addEventListener("click", closeChat);

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            sendMessage(input.value);
        });

        quickActions.addEventListener("click", (event) => {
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

        addMessage(
            "Hi! Welcome to CareerConnect. I'm your career guide. Ask me about jobs, internships, companies or your account.",
            "bot"
        );
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeChatbot);
    } else {
        initializeChatbot();
    }

})();
