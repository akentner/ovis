/** Labels for /statechart. Token 2 looks like token 1 in the composer but was retyped. */
interface State {
  readonly locked: boolean;
  readonly scenario: string;
  readonly handed: readonly number[];
  readonly text: Readonly<Record<"old" | "new", readonly number[]>>;
  readonly lostEdit: boolean;
  readonly unrestricted: boolean;
}
export const title = "Two tabs sending a composer draft";
export function state(v: State): string {
  const show = (tokens: readonly number[]) => tokens.map(n => ["", "original", "retyped", "suffix", "other"][n]).join("+") || "empty";
  return [
    `${v.scenario}, ${v.locked ? "with" : "without"} Web Locks`,
    `old: ${show(v.text.old)}, new: ${show(v.text.new)}`,
    `handed to send by: ${v.handed.join(", ") || "neither tab"}`,
    ...(v.lostEdit ? ["ack removed new typing"] : []),
    ...(v.unrestricted ? ["quoted handoff lacked its restriction"] : []),
  ].join("; ");
}

export function step(action: string): string | null {
  switch (action) {
    case "StartClaim": return "Enter the draft's send section and check the lease";
    case "ReadClaim": return "Read the saved text and compare it with the requested draft";
    case "Adopt": return "Remember a nonempty draft's persisted mark";
    case "CheckLease": return "Check the lease again in begin";
    case "Publish": return "Write the send lease";
    case "Handoff": return "Hand the payload and restriction to onSend; leave the section";
    case "Expire": return "The sender is gone and its lease ages out";
    case "Deliver": return "Another tab refreshes from current storage";
    case "EditBox": return "Append to or clear the box";
    case "Retype": return "Retype the original character as new input";
    case "ReadAck": return "Read the current text and decide what the acknowledgement keeps";
    case "WriteAck": return "Write the acknowledgement's remainder";
    case "AckMark": return "An emptied box drops its mark";
    case "End": return "End the send and remove its lease";
    case "StartMove": return "Enter the source section and refresh its text";
    case "ReadDestination": return "Refresh the destination text";
    case "CheckMove": return "Recheck the source lease; the text is already cached";
    case "MoveMark": return "Carry the restriction before copying text";
    case "Copy": return "Write the destination text";
    case "Clear": return "Clear the old text";
    case "FinishMove": return "Remove the old mark and leave the source section";
    default: return null;
  }
}
