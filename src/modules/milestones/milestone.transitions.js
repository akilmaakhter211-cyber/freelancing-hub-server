export function isMilestoneStartEligible(milestone, previousMilestones) {
  return (
    milestone.status === "ready_to_start" &&
    milestone.paymentStatus === "paid" &&
    previousMilestones.every(
      (previous) =>
        previous.status === "completed" && previous.paymentStatus === "paid"
    )
  );
}

export function milestonePlanMatchesBudget(milestones, budgetMinor) {
  return (
    milestones.length > 0 &&
    milestones.every(
      (milestone) =>
        Number.isSafeInteger(milestone.amountMinor) &&
        milestone.amountMinor > 0
    ) &&
    milestones.reduce((total, milestone) => total + milestone.amountMinor, 0) ===
      budgetMinor
  );
}
