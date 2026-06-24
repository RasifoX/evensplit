// When the split is "equal" the per-member value boxes are ignored, so grey them
// out to make that obvious while filling in the form.
(function () {
  var method = document.getElementById('method');
  var values = document.querySelectorAll('.value-input');
  if (!method) return;

  function sync() {
    var equal = method.value === 'equal';
    values.forEach(function (input) {
      input.disabled = equal;
    });
  }

  method.addEventListener('change', sync);
  sync();
})();
