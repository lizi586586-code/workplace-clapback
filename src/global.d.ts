declare module "*.png" {
  const value: string;
  export default value;
}

declare module "*?inline" {
  const value: string;
  export default value;
}

declare const chrome: {
  runtime: {
    getURL: (path: string) => string;
  };
};
