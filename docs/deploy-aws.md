# Deploy on AWS (about 30 minutes, mostly waiting)

What this builds, from `deploy/aws/possessed.yaml`:
- **One EC2 instance** (Amazon Linux 2023, `t3.small`) that clones this repository, builds the `Dockerfile` and runs the server. One instance only, because rooms live in memory.
- **A CloudFront distribution** in front of it. It gives you a free `https://dxxxxxxxx.cloudfront.net` address and passes WebSockets through. iPhones need HTTPS for tilt, and this provides it with no domain or certificate to manage.
- **Locked down:** the server port accepts traffic only from CloudFront (the AWS managed prefix list). There is no SSH. You get a shell through Session Manager if you need logs.
- Nothing else. No database, no storage. Deleting the stack removes everything.

**Cost** (rough, check current AWS pricing): about 20 US dollars a month in total, mostly the instance (about 15) and its public IPv4 address (about 4). CloudFront's free tier covers the traffic. Judging runs to 29 Jan 2027, so budget about 2 months, unless you have AWS credits.

Why not App Runner: it does not support WebSockets. Why not an Application Load Balancer: it needs a domain and certificate for HTTPS.

## Steps

### 1. Pick a region
Any region that has a default VPC. `us-east-1` (N. Virginia) is fine. Sign in to the AWS console and choose it in the top right.

### 2. Find two things the template asks for
- **The CloudFront prefix list ID.** Console: VPC, **Managed prefix lists**, find `com.amazonaws.global.cloudfront.origin-facing`, copy its ID (it looks like `pl-3b927c52`). Or with the CLI:
  ```bash
  aws ec2 describe-managed-prefix-lists --filters Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing --query 'PrefixLists[0].PrefixListId' --output text
  ```
- **A VPC and a public subnet.** The form offers drop-downs. Choose the default VPC and any subnet in it.

### 3. Create the stack
Console: CloudFormation, **Create stack**, **With new resources**, **Upload a template file**, choose `deploy/aws/possessed.yaml`, Next. Name it `possessed`. Fill in `VpcId`, `SubnetId` and `CloudFrontPrefixListId`; leave the rest. Next, Next, tick nothing else (it creates one IAM role; if asked to acknowledge IAM resources, tick the box), **Submit**.

Or with the CLI:
```bash
aws cloudformation create-stack --stack-name possessed --template-body file://deploy/aws/possessed.yaml \
  --capabilities CAPABILITY_IAM \
  --parameters ParameterKey=VpcId,ParameterValue=vpc-XXXX ParameterKey=SubnetId,ParameterValue=subnet-XXXX ParameterKey=CloudFrontPrefixListId,ParameterValue=pl-XXXX
```

### 4. Wait
The stack takes about 5 to 10 minutes (CloudFront is the slow part). The instance then needs another 3 to 5 minutes to build the container. Until then the address answers **502**. That is normal; wait and reload.

### 5. Open the address
CloudFormation, your stack, **Outputs**, `SiteUrl`. This is the address for the judges.

### 6. Check it worked
1. The landing page loads over HTTPS.
2. **Try it on this computer** shows a room code, and a virtual phone joins it (the candle count goes to 1).
3. `https://<address>/healthz` shows `{"ok":true,...}`.
4. Scan a QR code with a real phone: it connects, and tilt works on an iPhone. The join link under the QR code must start with `https://` and show the `cloudfront.net` address. If it shows `http://` or an `ec2-` address, tell Kiro.

### 7. If something is wrong
- **502 for more than 10 minutes:** open the instance in the EC2 console, Connect, Session Manager. Run `sudo docker ps` (the container should be running) and `sudo tail -50 /var/log/cloud-init-output.log`.
- **Page loads but phones never connect:** the WebSocket is blocked somewhere. Confirm the origin request policy is `AllViewer` and `/ws` is not cached.

### 8. Update the code later
Open a Session Manager shell and run:
```bash
cd /opt/possessed && sudo git pull && sudo docker build -t possessed . && sudo docker rm -f possessed && sudo docker run -d --name possessed --restart unless-stopped -p 8787:8787 possessed
```
Every restart clears the rooms, which is fine: a new room opens on page load.

### 9. Take it down after the judging period
CloudFormation, select the stack, **Delete**. Do this only after 29 Jan 2027. The project must stay online free of charge until then.

## Then
Send the `SiteUrl` to Kiro, who will put it into `docs/judge-instructions.md`, `docs/devpost-submission.md` and the README.
