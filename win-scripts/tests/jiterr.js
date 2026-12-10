const lines = (document.getElementById('log')?.textContent || '').split('\n');
return lines.filter(l => /rror|nhandled|unmapped|fatal|abort|crash|exception|svc|Kernel|ARM11/i.test(l) && !/frame-split|draw-mix/.test(l)).slice(0, 30);
