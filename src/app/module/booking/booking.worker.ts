
import { BookingService } from "./booking.service";

const EXPIRY_CHECK_INTERVAL = 30_000;

let expiryInterval: ReturnType<typeof setInterval> | undefined;
let isRunning = false;

const runExpiryCheck = async () => {
    if (isRunning) return;

    isRunning = true;

    try {
        const expiredCount = await BookingService.expirePendingBookings();

        if (expiredCount > 0) {
            console.log(
                `${expiredCount} expired booking(s) processed and stock released.`,
            );
        }
    } catch (error) {
        console.error("Booking expiry worker error:", error);
    } finally {
        isRunning = false;
    }
};

export const startBookingExpiryWorker = () => {
    if (expiryInterval) return;

    console.log("Booking expiry worker started.");

    // Run once at startup
    void runExpiryCheck();

    // Check every 30 seconds
    expiryInterval = setInterval(() => {
        void runExpiryCheck();
    }, EXPIRY_CHECK_INTERVAL);

    expiryInterval.unref();
};

export const stopBookingExpiryWorker = () => {
    if (expiryInterval) {
        clearInterval(expiryInterval);
        expiryInterval = undefined;
        console.log("Booking expiry worker stopped.");
    }
};
