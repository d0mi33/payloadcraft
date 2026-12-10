---
title: "AWS security, learned from zero"
slug: learn
date: 2026-12-09
layout: awslearn
dataset: aws_learn
track: field guides
summary: "How AWS decides whether a request goes through, drawn as flows: identity, policy evaluation, one S3 request through every check, KMS, VPCs, compute, detection and org guardrails."
tags: ["aws", "cloud", "iam", "s3", "fundamentals"]
---
Everything in AWS security comes back to one thing: a request arrives, gets checked, and is either allowed or not. The parts below draw that flow piece by piece. Open one only when you want the detail.
