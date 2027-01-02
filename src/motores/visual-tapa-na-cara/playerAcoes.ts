export const toggleMuteDe = (deps: any) => { const {videoRef, isMuted, setIsMuted} = deps;
    if (!videoRef.current) return;
    const nextMute = !isMuted;
    videoRef.current.muted = nextMute; if (!nextMute) { videoRef.current.volume = 1; videoRef.current.play().catch(() => {}); }
    setIsMuted(nextMute);
};
