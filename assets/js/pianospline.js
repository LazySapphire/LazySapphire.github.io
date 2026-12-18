const video = document.querySelector("video");
const play = document.querySelector(".play");
video.controls = false;
play.hidden = false;
play.addEventListener("click", () => {
  play.hidden = true;
  video.controls = true;
  video.focus();
  video.play().catch(() => {
    // Native controls remain available if the browser blocks playback.
  });
});
