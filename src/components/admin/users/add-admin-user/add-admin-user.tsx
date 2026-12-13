import React, { useState, useEffect } from "react"
import { cloneDeep } from "lodash"
import styled from "styled-components"
import { Card, message, Spin } from "antd"
import AdminAccountDetails from "./admin-account-details"
import ReviewAdminAccountDetails from "./review-admin-details"
import { functions } from "../../../../lib/firebase"
import { httpsCallable } from "firebase/functions"
import CustomMessage from "../../../custom-message"

const layout = {
  labelCol: { span: 24 },
  wrapperCol: { span: 24 },
}

const AddAdminUser = ({ setPage }: any) => {
  const [step, setStep] = useState("account-details")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [accountDetails, setAccountDetails] = useState({
    email: null,
    name: null,
    password: null,
    confirmpassword: null,
  })

  const getCurrentForm = (step: any) => {
    switch (step) {
      case "account-details":
        return (
          <AdminAccountDetails
            layout={layout}
            setStep={setStep}
            values={accountDetails}
            setValues={setAccountDetails}
          />
        )

      case "review":
        return (
          <ReviewAdminAccountDetails
            setStep={setStep}
            accountDetails={accountDetails}
            submitForm={submitForm}
          />
        )
      default:
        return (
          <AdminAccountDetails
            layout={layout}
            setStep={setStep}
            values={accountDetails}
            setValues={setAccountDetails}
          />
        )
    }
  }

  // Created on the server so the signed-in admin stays signed in
  // (creating the login here would switch the session to the new account).
  const submitForm = async () => {
    setIsSubmitting(true)
    try {
      const createAdmin = httpsCallable(functions, "createAdminAccount")
      await createAdmin({
        email: accountDetails.email,
        name: accountDetails.name,
        password: accountDetails.password,
      })
      setTimeout(() => {
        setPage("users-manage-accounts")
      }, 3000)

      CustomMessage(
        "success",
        "Successfully registered admin account. Redirecting to 'Manage Accounts' tab..."
      )
    } catch (error: any) {
      console.log(error)
      CustomMessage("error", error.message)
    }
    setIsSubmitting(false)
  }

  return (
    <AddAdminUserWrapper>
      <div className="content">
        <Card
          title="New Admin User"
          headStyle={{ fontSize: "1.5rem", textAlign: "center" }}
          bodyStyle={{ paddingBottom: "0" }}
        >
          <Spin spinning={isSubmitting}>{getCurrentForm(step)}</Spin>
        </Card>
      </div>
    </AddAdminUserWrapper>
  )
}

const AddAdminUserWrapper = styled.div`
  .content {
    max-width: 1000px;
    margin: auto;
  }
`

export default AddAdminUser
