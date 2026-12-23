document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("createevent-form");

    if (!form) {
        console.error("Create Event form not found!");
        return;
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const formData = new FormData(e.target);

        const response = await fetch ("/processcreateevent", {
            method: "POST",
            body: formData
        });

        const result = await response.json();

        const errorDiv = document.getElementById("createevent-error");

        if (result.success === 1) {
            window.location.href = result.redirect;
        } else {
            errorDiv.className = "createevent-error";
            errorDiv.textContent = result.error;
        }
    });
});