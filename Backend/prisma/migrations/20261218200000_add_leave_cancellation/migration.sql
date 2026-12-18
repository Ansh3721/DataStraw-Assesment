ALTER TYPE "LeaveStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "LeaveRequest"
ADD COLUMN "cancellationMessage" TEXT,
ADD COLUMN "cancelledAt" TIMESTAMP(3);
