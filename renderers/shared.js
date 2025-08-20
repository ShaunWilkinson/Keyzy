// Helper to show a Bootstrap alert
function showAlert(message, type = "error") {
	let alertBox = document.getElementById(`${type}Alert`);
	let alertClass = 'alert-danger'
	switch(type) {
		case "success":
			alertClass = 'alert-success';
			break;
		case "info":
			alertClass = 'alert-info';
			break;
		case "error":
			alertClass = 'alert-danger';
			break;
	}

	if (!alertBox) {
		alertBox = document.createElement("div");
		alertBox.id = `${type}Alert`;
		alertBox.className = `alert ${alertClass} alert-dismissible fade show position-fixed bottom-0 start-50 translate-middle-x mt-3`;
		alertBox.style.zIndex = 2000;
		alertBox.role = "alert";
		alertBox.innerHTML = `
			<span id="${type}AlertMsg"></span>
			<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
		`;
		document.body.appendChild(alertBox);
	}
	
	document.getElementById(`${type}AlertMsg`).textContent = message;
	alertBox.classList.add("show");
	setTimeout(() => {
		if (alertBox) alertBox.remove();
	}, 6000);
}