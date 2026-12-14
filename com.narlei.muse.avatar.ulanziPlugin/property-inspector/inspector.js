const DEFAULTS = { url: 'https://muse.ai/', fps: '10', mode: 'headless', executablePath: '' };
let form = null;

$UD.connect();

$UD.onConnected(() => {
  form = document.querySelector('#property-inspector');
  Utils.setFormValue(DEFAULTS, form);
  document.querySelector('.uspi-wrapper').classList.remove('hidden');
  form.addEventListener('input', Utils.debounce(() => $UD.sendParamFromPlugin(Utils.getFormValue(form)), 400));
});

$UD.onAdd((jsn) => { if (jsn && jsn.param) render(jsn.param); });
$UD.onParamFromApp((jsn) => { if (jsn && jsn.param) render(jsn.param); });

function render(params) {
  if (form) Utils.setFormValue({ ...DEFAULTS, ...params }, form);
}
