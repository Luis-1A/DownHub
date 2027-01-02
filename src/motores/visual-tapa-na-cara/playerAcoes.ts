export const toggleMuteDe = (deps: any) => { const {videoRef, isMuted, setIsMuted} = deps;
    if (!videoRef.current) return;
    const nextMute = !isMuted;
    videoRef.current.muted = nextMute; if (!nextMute) { videoRef.current.volume = 1; videoRef.current.play().catch(() => {}); }
    setIsMuted(nextMute);
};
export const toggleFullscreenDe = (deps: any) => { const {playerContainerRef} = deps;
    if (!playerContainerRef.current) return;
    if (!document.fullscreenElement) {
      playerContainerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
};
export const togglePlayDe =  (deps: any) => { const {videoRef, isPlaying, setIsPlaying, dispararHumor, playPromiseRef} = deps;
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      const promise = video.play();
      if (promise !== undefined) {
        playPromiseRef.current = promise;
        promise
          .then(() => {
            playPromiseRef.current = null;
          })
          .catch((err: any) => {
            playPromiseRef.current = null;
            // Catch AbortError when play was cleanly interrupted by pause
            if (err?.name !== 'AbortError') {
              console.warn('Playback notice:', err?.message || err);
            }
          });
      }
    } else {
      if (playPromiseRef.current) {
        playPromiseRef.current
          .then(() => {
            if (videoRef.current && !videoRef.current.paused) {
              videoRef.current.pause();
            }
          })
          .catch(() => {});
      } else {
        video.pause();
      }
    }
};
export const handleSeekDe = (deps: any, e: any) => { const {videoRef, setCurrentTime} = deps;
    const time = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };
export const handleVideoTapDe = (deps: any, e: any) => { const {togglePlay, toggleMute, isMuted} = deps; if (isMuted) { toggleMute(); } else { togglePlay(); } };
export const handleVideoMetadataDe =  (deps: any, e: any) => { const {videoRef, setDuration, setCurrentTime, setVideoDims, setAspectRatio} = deps;
    const v = e.currentTarget;
    if (v.videoWidth && v.videoHeight) {
      const ratio = v.videoWidth / v.videoHeight;
      setVideoDims({ width: v.videoWidth, height: v.videoHeight });
      setAspectRatio(ratio);
    }
    setDuration(v.duration || 0);
};
