(function () {
  let selectedRegion = "cn";
  let pollTimer = null;

  const $stepRegion = document.getElementById("step-region");
  const $stepAuth = document.getElementById("step-auth");
  const $stepSuccess = document.getElementById("step-success");
  const $stepError = document.getElementById("step-error");

  // Region selection
  document.querySelectorAll(".region-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".region-btn")
        .forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      selectedRegion = btn.dataset.region;
    });
  });

  // Start button
  document.getElementById("btn-start").addEventListener("click", startAuth);

  // Reset / retry
  document.getElementById("btn-reset").addEventListener("click", reset);
  document.getElementById("btn-retry").addEventListener("click", reset);

  // Copy
  document.getElementById("btn-copy").addEventListener("click", () => {
    const input = document.getElementById("token-value");
    navigator.clipboard.writeText(input.value).then(() => {
      const btn = document.getElementById("btn-copy");
      btn.textContent = "已复制";
      setTimeout(() => (btn.textContent = "复制"), 1500);
    });
  });

  function showStep(step) {
    [$stepRegion, $stepAuth, $stepSuccess, $stepError].forEach((el) =>
      el.classList.add("hidden")
    );
    step.classList.remove("hidden");
  }

  function reset() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    showStep($stepRegion);
  }

  async function startAuth() {
    const btn = document.getElementById("btn-start");
    btn.disabled = true;
    btn.textContent = "请求中...";

    try {
      const resp = await fetch("/api/auth/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ region: selectedRegion }),
      });

      const data = await resp.json();

      if (!resp.ok || data.error) {
        throw new Error(data.error || "Request failed");
      }

      // Show auth step
      document.getElementById("user-code").textContent = data.userCode;
      const link = document.getElementById("verify-link");
      link.href = data.verificationUri;
      showStep($stepAuth);
      document.getElementById("poll-status").textContent = "等待授权中...";

      // Open verification page
      window.open(data.verificationUri, "_blank");

      // Start polling
      startPolling(data.sessionId);
    } catch (err) {
      showError(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "领取 7 天 Key";
    }
  }

  function startPolling(sessionId) {
    if (pollTimer) clearInterval(pollTimer);

    pollTimer = setInterval(async () => {
      try {
        const resp = await fetch(`/api/auth/poll/${sessionId}`);
        const data = await resp.json();

        if (data.status === "success") {
          clearInterval(pollTimer);
          pollTimer = null;
          showSuccess(data);
        } else if (data.status === "expired") {
          clearInterval(pollTimer);
          pollTimer = null;
          showError("授权超时，请重试");
        } else if (data.status === "error") {
          clearInterval(pollTimer);
          pollTimer = null;
          showError(data.message || "授权失败");
        }
        // pending: keep polling
      } catch {
        // network error, keep polling
      }
    }, 2000);
  }

  function showSuccess(data) {
    document.getElementById("token-value").value = data.accessToken;

    const notif = document.getElementById("notification-msg");
    if (data.notificationMessage) {
      notif.textContent = data.notificationMessage;
      notif.classList.remove("hidden");
    } else {
      notif.classList.add("hidden");
    }

    if (data.expiresAt) {
      const date = new Date(data.expiresAt * 1000);
      document.getElementById("expires-at").textContent =
        "过期时间: " + date.toLocaleString("zh-CN");
    }

    showStep($stepSuccess);
  }

  function showError(msg) {
    document.getElementById("error-msg").textContent = msg;
    showStep($stepError);
  }
})();
