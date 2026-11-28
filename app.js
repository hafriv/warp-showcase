const motion = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
const hero = document.querySelector(".hero-figure");
const instrument = hero.querySelector(".hero-instrument");

hero.addEventListener("pointermove", (event) => {
  if (!motion.matches) return;
  const bounds = hero.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - 0.5;
  const y = (event.clientY - bounds.top) / bounds.height - 0.5;
  instrument.style.setProperty("--x", `${-y * 9}deg`);
  instrument.style.setProperty("--y", `${x * 12}deg`);
});

function resetInstrument() {
  instrument.style.removeProperty("--x");
  instrument.style.removeProperty("--y");
}

hero.addEventListener("pointerleave", resetInstrument);
motion.addEventListener("change", resetInstrument);

const gallery = document.querySelector("[data-gallery]");
const tablist = gallery.querySelector('[role="tablist"]');
const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));

function showPanel(index) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute("aria-selected", selected);
    tab.tabIndex = selected ? 0 : -1;
    panels[position].hidden = !selected;
  });
}

tabs.forEach((tab, index) => {
  panels[index].setAttribute("role", "tabpanel");
  panels[index].setAttribute("aria-labelledby", tab.id);
  tab.addEventListener("click", () => showPanel(index));
  tab.addEventListener("keydown", (event) => {
    const next = {
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    showPanel(next);
    tabs[next].focus();
  });
});
showPanel(0);
gallery.classList.add("is-enhanced");
tablist.hidden = false;

const lightbox = document.querySelector(".lightbox");
if (typeof lightbox.showModal === "function") {
  const largeImage = lightbox.querySelector("img");
  gallery.querySelectorAll(".screen").forEach(link => {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      largeImage.src = link.href;
      largeImage.alt = link.querySelector("img").alt;
      lightbox.showModal();
    });
  });
  lightbox.querySelector("[data-close]").addEventListener("click", () => lightbox.close());
  lightbox.addEventListener("click", event => {
    if (event.target === lightbox) {
      const area = lightbox.getBoundingClientRect();
      if (event.clientX < area.left || event.clientX > area.right ||
          event.clientY < area.top || event.clientY > area.bottom) lightbox.close();
    }
  });
}

if ("IntersectionObserver" in window) {
  const links = Array.from(document.querySelectorAll(".nav nav a"));
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const link = links.find(item => item.hash.slice(1) === entry.target.id);
      if (entry.isIntersecting) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }, { rootMargin: "-18% 0px -60% 0px" });
  links.forEach(link => observer.observe(document.querySelector(link.hash)));
}

// Amplitudes measured from the included WARP preset previews.
const peaks = {"reese": [90, 92, 95, 95, 96, 96, 96, 91, 22, 80, 96, 100, 94, 94, 90, 88, 87, 87, 91, 94, 93, 89, 85, 80, 13, 67, 89, 84, 83, 82, 87, 88, 90, 75, 13, 88, 89, 84, 79, 80, 85, 93, 96, 48, 10, 9, 9, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8], "pad": [19, 25, 30, 35, 39, 43, 49, 50, 54, 55, 61, 64, 70, 71, 74, 77, 85, 86, 82, 81, 86, 86, 88, 88, 87, 87, 84, 90, 94, 97, 92, 95, 94, 94, 95, 92, 93, 91, 94, 98, 96, 92, 89, 99, 99, 99, 100, 98, 97, 98, 98, 97, 93, 95, 94, 96, 92, 90, 90, 82, 75, 59, 48, 31], "bell": [79, 78, 77, 76, 75, 89, 89, 89, 89, 85, 92, 93, 93, 93, 93, 97, 98, 97, 93, 92, 89, 87, 85, 95, 95, 95, 95, 92, 98, 98, 95, 93, 93, 97, 97, 95, 92, 89, 96, 100, 99, 98, 96, 92, 84, 80, 75, 74, 75, 73, 75, 70, 63, 63, 63, 61, 58, 56, 55, 50, 44, 37, 28, 19]};
const tracks = Array.from(document.querySelectorAll("[data-track]"));

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

tracks.forEach(track => {
  const audio = track.querySelector("audio");
  const title = track.querySelector("h3").textContent;
  const player = document.createElement("div");
  player.className = "player";
  player.innerHTML = [
    '<button type="button"><span class="play-icon" aria-hidden="true"></span></button>',
    '<div class="wave"><div class="wave-bars" aria-hidden="true"></div><input type="range" min="0" max="100" value="0" step="1"></div>',
    '<span class="track-time" aria-hidden="true">0:00</span>',
    '<span class="track-status" role="status" hidden></span>'
  ].join("");
  const button = player.querySelector("button");
  const seek = player.querySelector("input");
  const time = player.querySelector(".track-time");
  const status = player.querySelector(".track-status");
  const wave = player.querySelector(".wave-bars");
  const bars = peaks[track.dataset.track].map(peak => {
    const bar = document.createElement("span");
    bar.style.setProperty("--level", `${peak}%`);
    return bar;
  });
  wave.append(...bars);
  seek.setAttribute("aria-label", `Позиция записи ${title}`);

  let pendingSeek = null;
  function updateProgress(value) {
    seek.value = value;
    bars.forEach((bar, index) => bar.classList.toggle("is-past", (index + 1) * 100 / bars.length <= value));
    const current = audio.currentTime;
    time.textContent = formatTime(current);
    seek.setAttribute("aria-valuetext", formatTime(current));
  }

  function updateState() {
    const playing = !audio.paused && !audio.ended;
    track.classList.toggle("is-playing", playing);
    button.setAttribute("aria-label", `${playing ? "Пауза" : "Слушать"} - ${title}`);
  }

  function showError() {
    status.textContent = "Не удалось воспроизвести запись.";
    status.hidden = false;
    updateState();
  }

  button.addEventListener("click", async () => {
    status.hidden = true;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    tracks.forEach(other => {
      if (other !== track) other.querySelector("audio").pause();
    });
    if (audio.ended) audio.currentTime = 0;
    try {
      await audio.play();
    } catch (error) {
      if (error.name !== "AbortError") showError();
    }
  });
  seek.addEventListener("input", () => {
    const value = Number(seek.value);
    if (Number.isFinite(audio.duration)) audio.currentTime = value * audio.duration / 100;
    else {
      pendingSeek = value;
      if (audio.networkState === HTMLMediaElement.NETWORK_EMPTY || audio.preload === "none") {
        audio.preload = "metadata";
        audio.load();
      }
    }
    updateProgress(value);
  });
  audio.addEventListener("loadedmetadata", () => {
    if (pendingSeek !== null) {
      audio.currentTime = pendingSeek * audio.duration / 100;
      pendingSeek = null;
    }
    updateProgress(100 * audio.currentTime / audio.duration);
  });
  audio.addEventListener("timeupdate", () => updateProgress(100 * audio.currentTime / audio.duration || 0));
  ["play", "pause", "ended"].forEach(event => audio.addEventListener(event, updateState));
  audio.addEventListener("error", showError);
  updateState();
  updateProgress(0);
  track.append(player);
  audio.classList.add("is-managed");
});
