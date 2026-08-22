$(document).ready(function () {

    let cameraStream = null;
    let scanningMode = "isbn";


    const $video = $("#cameraPreview");
    const $placeholder = $("#cameraPlaceholder");
    const $cameraContainer = $(".camera-container");
    const $isbnFrame = $("#isbnFrame");
    const $coverFrame = $("#coverFrame");

    const $scanButton = $("#scanButton");
    const $coverButton = $("#coverButton");

    const $status = $("#scannerStatus");
    const $error = $("#cameraError");


    /*
     * -------------------------------
     * Camera
     * -------------------------------
     */

    async function startCamera() {

        $error.addClass("hidden");

        if (!navigator.mediaDevices ||
            !navigator.mediaDevices.getUserMedia) {

            showCameraError();
            return;
        }

        try {

            cameraStream =
                await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: {
                            ideal: "environment"
                        },
                        width: {
                            ideal: 1920
                        },
                        height: {
                            ideal: 1080
                        }
                    },
                    audio: false
                });

            $video[0].srcObject = cameraStream;

            await $video[0].play();

            $video.addClass("active");
            $placeholder.addClass("hidden");

            $cameraContainer.addClass("scanning");

            $status.text(
                scanningMode === "isbn"
                    ? "Scanning for ISBN"
                    : "Scanning book cover"
            );

            $scanButton.addClass("active");

        } catch (error) {

            console.error("Camera error:", error);

            showCameraError();

        }
    }


    function stopCamera() {

        if (cameraStream) {

            cameraStream
                .getTracks()
                .forEach(function (track) {
                    track.stop();
                });

            cameraStream = null;
        }

        $video[0].srcObject = null;

        $video.removeClass("active");

        $placeholder.removeClass("hidden");

        $cameraContainer.removeClass("scanning");

        $scanButton.removeClass("active");

        $status.text("Camera ready");
    }


    function showCameraError() {

        stopCamera();

        $error.removeClass("hidden");

        $status.text("Camera unavailable");
    }


    /*
     * -------------------------------
     * Scanner mode
     * -------------------------------
     */

    function setISBNMode() {

        scanningMode = "isbn";

        $isbnFrame.removeClass("hidden");
        $coverFrame.addClass("hidden");

        $scanButton.addClass("active");
        $coverButton.removeClass("active");

        if (cameraStream) {
            $status.text("Scanning for ISBN");
        }
    }


    function setCoverMode() {

        scanningMode = "cover";

        $isbnFrame.addClass("hidden");
        $coverFrame.removeClass("hidden");

        $scanButton.removeClass("active");
        $coverButton.addClass("active");

        if (cameraStream) {
            $status.text("Scanning book cover");
        }
    }


    /*
     * -------------------------------
     * Buttons
     * -------------------------------
     */

    $scanButton.on("click", function () {

        setISBNMode();

        if (cameraStream) {

            stopCamera();

        } else {

            startCamera();
        }
    });


    $coverButton.on("click", function () {

        setCoverMode();

        if (!cameraStream) {
            startCamera();
        }

    });


    /*
     * -------------------------------
     * Cleanup
     * -------------------------------
     */

    $(window).on("beforeunload", function () {
        stopCamera();
    });


    /*
     * -------------------------------
     * Initial state
     * -------------------------------
     */

    setISBNMode();

});