# Deploying Glance

1. Run `go test ./...` and `npm run build`.
2. Commit directly to `main` and run `git push origin main` using the `kyrrigle` GitHub account. Vercel deploys automatically.
3. Run `vercel inspect glance-sable-nu.vercel.app` and confirm the new deployment is `Ready`.

To rebuild an existing production deployment, run `vercel redeploy <deployment-url> --environment production`.
