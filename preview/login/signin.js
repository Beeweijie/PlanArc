const form = document.querySelector("form");
const password = document.getElementById("password");
const reveal = document.getElementById("reveal");
const submit = document.getElementById("submit");
const error = document.getElementById("error");

reveal.addEventListener("click", () => {
  const hidden = password.type === "password";
  password.type = hidden ? "text" : "password";
  reveal.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
});

form.addEventListener("input", () => { error.textContent = ""; });
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  submit.querySelector("span").textContent = "Signing in…";
  error.textContent = "";
  try {
    const response = await fetch(form.action, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        username: form.elements.username.value.trim(),
        password: password.value,
      }),
    });
    if (response.status === 204) {
      password.value = "";
      window.location.replace("/#workspace");
      return;
    }
    if (response.status === 401) {
      error.textContent = "Incorrect username or password. Please try again.";
      password.select();
    } else {
      error.textContent = "Unable to sign in. Please try again.";
    }
  } catch {
    error.textContent = "Check your connection and try again.";
  }
  submit.disabled = false;
  submit.querySelector("span").textContent = "Sign in";
});
