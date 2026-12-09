const errs=[]; window.addEventListener('error', e=>errs.push(e.message+' @'+e.lineno+':'+e.colno)); await new Promise(r=>setTimeout(r,1200)); return errs.slice(0,3);
