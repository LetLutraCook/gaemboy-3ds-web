const t=i=>document.getElementById(i).textContent;return [t('s-fps'),t('s-speed'),t('s-ms'),t('s-frames'),document.getElementById('notice').hidden?'':t('notice')].join(' | ')
