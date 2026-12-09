const l = self.__gb3ds_loopDebug || null;
return { hasRaf: typeof self.requestAnimationFrame, loopKeys: l ? Object.keys(l) : null };
