const toggle = document.querySelector(".menu-toggle");
const mobileMenu = document.querySelector(".mobile-menu");

// Show menu of navbar in mobile view
toggle.addEventListener("click", () => {
    mobileMenu.classList.toggle("show");
});

// Hide menu of navbar in mobile view
document.addEventListener("click", (e) => {
    if (
      mobileMenu.classList.contains("show") &&
      !mobileMenu.contains(e.target) &&
      !toggle.contains(e.target)
    ) {
      mobileMenu.classList.remove("show");
    }
});