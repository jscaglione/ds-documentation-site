export {};

declare module "react" {
  interface DialogHTMLAttributes<T> {
    /** Light-dismiss behavior for `<dialog>`. Not yet in the React 18 DOM types. */
    closedby?: "any" | "closerequest" | "none";
  }
}
