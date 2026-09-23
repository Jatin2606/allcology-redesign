document.querySelectorAll("[data-tab]").forEach(button => {
  button.addEventListener("click", () => {
    const group = button.closest("[data-tabs]");
    group.querySelectorAll("[data-tab]").forEach(tab => {
      const selected = tab === button;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    group.querySelectorAll("[data-panel]").forEach(panel => {
      panel.hidden = panel.id !== button.getAttribute("aria-controls");
    });
  });
});

const contactForm = document.querySelector("#contact-form");
if (contactForm) {
  contactForm.addEventListener("submit", event => {
    event.preventDefault();
    const status = document.querySelector("#form-status");
    status.textContent = "Thank you. This outline form is ready to connect to the lab's preferred email service.";
    contactForm.reset();
  });
}
