document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("login-form");

    if (!form) {
        console.error("Login form not found!");
        return;
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const formData = new FormData(e.target);

        const response = await fetch("/processlogin", {
            method: "POST",
            body: formData
        });

        const result = await response.json();

        const errorDiv = document.getElementById("authentication-error");

        if (result.success === 1) {
            window.location.href = result.redirect;
        } else {
            errorDiv.className = "authentication-error";
            errorDiv.textContent = `Invalid credentials. Attempts: ${result.attempts}`;
        }
    });
});

document.addEventListener("DOMContentLoaded", () => {
    const registerForm = document.getElementById("register-form");

    if (!registerForm) {
        console.error("Register form not found!");
        return;
    }

    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const formData = new FormData(e.target);

        const response = await fetch("/processregister", {
            method: "POST",
            body: formData
        });

        const result = await response.json();

        const errorDiv = document.getElementById("authentication-error");

        if (result.success === 1) {
            window.location.href = result.redirect;
        } else {
            errorDiv.className = "authentication-error";
            errorDiv.textContent = 'User already exists. Please choose a different email.';
        }
    });
});
